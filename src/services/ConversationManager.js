/**
 * Gestor de conversaciones
 * Maneja estados, fases del embudo y persistencia
 */

const fs = require('fs');
const path = require('path');
const ConversationState = require('../models/ConversationState');
const { PHASES, CONVERSATION_STATUS } = require('../config/constants');
const { detectMaterial, detectUseCase, extractSize } = require('../utils/validators');
const logger = require('../utils/logger');
const ContextExtractor = require('./ContextExtractor');

class ConversationManager {
  constructor(whatsappService = null) {
    this.conversations = new Map();
    this.dataPath = path.join(process.cwd(), 'src/data/activeChats.json');
    this.contextExtractor = new ContextExtractor();
    this.whatsappService = whatsappService;
    this.loadConversations();
  }

  /**
   * Carga conversaciones desde archivo
   */
  loadConversations() {
    try {
      const dataDir = path.dirname(this.dataPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      if (fs.existsSync(this.dataPath)) {
        const data = JSON.parse(fs.readFileSync(this.dataPath, 'utf8'));
        
        for (const [number, stateData] of Object.entries(data.chats || {})) {
          const state = ConversationState.fromJSON(stateData);
          this.conversations.set(number, state);
        }
        
        logger.info(`Cargadas ${this.conversations.size} conversaciones`);
      }
    } catch (error) {
      logger.error('Error al cargar conversaciones:', error);
    }
  }

  /**
   * Guarda conversaciones en archivo
   */
  saveConversations() {
    try {
      const data = {
        chats: {},
        lastUpdated: new Date().toISOString()
      };

      for (const [number, state] of this.conversations.entries()) {
        data.chats[number] = state.toJSON();
      }

      fs.writeFileSync(this.dataPath, JSON.stringify(data, null, 2));
      
      // Log mejorado para debugging
      const chatsWithFollowUp = Object.values(data.chats).filter(c => c.lastFollowUpStep > 0).length;
      logger.info(`💾 Conversaciones guardadas (${this.conversations.size} total, ${chatsWithFollowUp} con seguimiento)`);
    } catch (error) {
      logger.error('Error al guardar conversaciones:', error);
    }
  }

  /**
   * Crea una nueva conversación
   */
  createConversation(number) {
    logger.info(`🔍 createConversation llamado para ${number}`);
    
    if (this.conversations.has(number)) {
      logger.warn(`⚠️ Conversación ya existe para ${number} - NO se creará nueva ni se aplicará etiqueta`);
      return this.conversations.get(number);
    }

    const state = new ConversationState(number);
    this.conversations.set(number, state);
    this.saveConversations();
    
    logger.info(`✅ Nueva conversación creada para ${number}`);
    
    // Aplicar etiqueta "BOT" si el sistema de etiquetas está activado
    logger.info(`🏷️ Verificando sistema de etiquetas: ENABLE_WHATSAPP_LABELS=${process.env.ENABLE_WHATSAPP_LABELS}, whatsappService=${!!this.whatsappService}`);
    if (process.env.ENABLE_WHATSAPP_LABELS === 'true' && this.whatsappService) {
      logger.info(`🏷️ Aplicando etiqueta "BOT" a ${number}...`);
      this.whatsappService.addLabel(number, 'BOT').then(success => {
        if (success) {
          logger.info(`✅ Etiqueta "BOT" aplicada correctamente a ${number}`);
        } else {
          logger.warn(`⚠️ Etiqueta "BOT" NO se aplicó en WhatsApp para ${number} (pero se guardó internamente)`);
        }
      }).catch(err => {
        logger.error(`❌ Error al aplicar etiqueta BOT a ${number}:`, err.message);
      });
    } else {
      logger.warn(`⚠️ Sistema de etiquetas desactivado o whatsappService no disponible para ${number}`);
    }
    
    // Emitir evento
    const eventLogger = require('../utils/eventLogger');
    eventLogger.conversationStarted(number, state.phase);
    return state;
  }

  /**
   * Obtiene una conversación existente
   */
  getConversation(number) {
    return this.conversations.get(number) || null;
  }

  /**
   * Verifica si una conversación está activa
   * Retorna false si está completada, abandonada, pausada o no existe
   */
  isActive(number) {
    const state = this.conversations.get(number);
    if (!state) {
      return false; // No existe
    }
    // Solo retorna true si está activa (no completada, abandonada ni pausada)
    return state.status === CONVERSATION_STATUS.ACTIVE;
  }

  /**
   * Actualiza una conversación
   */
  updateConversation(number, data) {
    const state = this.conversations.get(number);
    if (!state) {
      logger.warn(`Intento de actualizar conversación inexistente: ${number}`);
      return null;
    }

    state.update(data);
    this.analyzeAndUpdateContext(state, data);
    this.saveConversations();
    
    return state;
  }

  /**
   * Analiza contexto y actualiza estado automáticamente
   * Usa LLM para extracción inteligente, con fallback a keywords
   */
  async analyzeAndUpdateContext(state, data) {
    let extracted = null;
    
    try {
      // Intentar extracción con LLM primero
      extracted = await this.contextExtractor.extractContext(state.messages);
      
      if (extracted) {
        // EL LLM ES LA FUENTE DE VERDAD - Actualizar estado según lo que el LLM determine
        // No usar condiciones "si no existe", el LLM puede actualizar o corregir valores
        
        // Material: Solo actualizar si el LLM detectó explícitamente (no null)
        // Si el LLM retorna null, significa que no hay señal clara, no actualizamos
        if (extracted.material !== null && extracted.material !== undefined) {
          state.material = extracted.material;
          logger.debug(`Material definido por LLM: ${extracted.material}`);
        } else if (extracted.material === null) {
          // El LLM explícitamente dice que no hay material - no hacer nada (mantener estado actual o null)
          logger.debug('LLM confirmó que no hay material detectado');
        }
        
        if (extracted.useCase) {
          state.useCase = extracted.useCase;
          if (extracted.useCase === 'commercial') {
            state.intensiveUse = true;
          }
          logger.debug(`Tipo de uso definido por LLM: ${extracted.useCase}`);
        }
        
        // Medida: El LLM puede decir explícitamente que NO tiene medida (false)
        if (extracted.hasSize !== undefined) {
          state.hasSize = extracted.hasSize;
          if (extracted.hasSize && extracted.sizeValue) {
            state.sizeValue = extracted.sizeValue;
            logger.debug(`Medida definida por LLM: ${extracted.sizeValue}`);
          } else {
            // Si el LLM dice que no tiene medida, limpiar el valor previo
            state.sizeValue = null;
            logger.debug('LLM confirmó que NO hay medida');
          }
        }
        
        // Diseño: El LLM puede decir explícitamente que NO tiene diseño (false)
        if (extracted.hasDesign !== undefined) {
          state.hasDesign = extracted.hasDesign;
          if (extracted.hasDesign) {
            state.designType = extracted.designType || 'confirmed';
            logger.debug('Diseño definido por LLM');
          } else {
            // Si el LLM dice que no tiene diseño, limpiar valores previos
            state.designType = null;
            logger.debug('LLM confirmó que NO hay diseño');
          }
        }
      }
    } catch (error) {
      logger.warn('Error en extracción con LLM, usando fallback:', error.message);
      extracted = null; // Asegurar que extracted es null en caso de error
    }

    // Fallback SOLO para material (keywords más confiables)
    // NO usar fallback para medida porque puede confundir números con medidas
    const allUserMessages = state.messages
      .filter(msg => !msg.isBot)
      .map(msg => msg.text)
      .join(' ');

    const lastBotMessage = state.messages
      .filter(msg => msg.isBot)
      .slice(-1)
      .map(msg => msg.text)
      .join(' ');

    const allTextForMaterial = `${allUserMessages} ${lastBotMessage}`.toLowerCase();

    // Fallback para material SOLO si el LLM no retornó nada (null o undefined)
    // Pero el fallback también debe ser estricto - solo detectar con keywords claras
    // NO usar fallback si el LLM explícitamente dijo null (no hay material)
    if (extracted && extracted.material === null) {
      // El LLM dijo explícitamente que no hay material - respetar eso
      logger.debug('LLM indicó null para material, no usar fallback');
    } else if (!state.material && allTextForMaterial) {
      // Solo usar fallback si el LLM no detectó nada Y no hay material en estado
      // Pero el fallback también debe ser conservador
      const material = detectMaterial(allTextForMaterial);
      if (material) {
        state.material = material;
        logger.debug(`Material detectado por fallback: ${material}`);
      }
    }

    // NO usar fallback para medida - puede confundir "20 tablas" con "20cm"
    // El LLM debe determinar esto correctamente

    // Actualizar fase según progreso
    this.updatePhase(state);
  }

  /**
   * Actualiza la fase del embudo según el progreso
   */
  updatePhase(state) {
    if (state.phase === PHASES.INITIAL && state.material) {
      state.phase = PHASES.EDUCATION;
    }

    if (state.phase === PHASES.EDUCATION && (state.hasDesign || state.hasSize)) {
      state.phase = PHASES.COLLECTION;
    }

    if (state.isObjectiveComplete()) {
      state.phase = PHASES.COMPLETE;
    }
  }

  /**
   * Marca diseño como recibido
   */
  markDesignReceived(number, designType = 'image', description = null, imagePath = null) {
    const state = this.conversations.get(number);
    if (!state) return null;

    state.hasDesign = true;
    state.designType = designType;
    state.designDescription = description;
    state.designImagePath = imagePath;

    this.updatePhase(state);
    this.saveConversations();

    logger.info(`Diseño recibido para ${number}`);
    
    // Emitir evento de actualización
    const eventLogger = require('../utils/eventLogger');
    eventLogger.conversationUpdated(number, { hasDesign: true });
    return state;
  }

  /**
   * Marca medida como recibida
   */
  markSizeReceived(number, sizeValue) {
    const state = this.conversations.get(number);
    if (!state) return null;

    state.hasSize = true;
    state.sizeValue = sizeValue;

    this.updatePhase(state);
    this.saveConversations();

    logger.info(`Medida recibida para ${number}: ${sizeValue}`);
    
    // Emitir evento de actualización
    const eventLogger = require('../utils/eventLogger');
    eventLogger.conversationUpdated(number, { hasSize: true, sizeValue });
    return state;
  }

  /**
   * Verifica si el objetivo está cumplido
   */
  isObjectiveComplete(number) {
    const state = this.conversations.get(number);
    return state ? state.isObjectiveComplete() : false;
  }

  /**
   * Desactiva el bot para un número (después de handoff)
   */
  deactivate(number) {
    const state = this.conversations.get(number);
    if (!state) return;

    state.markComplete();
    this.saveConversations();

    logger.info(`Bot desactivado para ${number}`);
  }

  /**
   * Pausa una conversación (comando manual del vendedor)
   */
  pauseConversation(number) {
    const state = this.conversations.get(number);
    if (!state) {
      return false;
    }

    state.markPaused('vendor_command');
    this.saveConversations();

    logger.info(`Conversación pausada para ${number}`);
    return true;
  }


  /**
   * Obtiene todas las conversaciones (Map completo)
   */
  getAllConversations() {
    return this.conversations;
  }

  /**
   * Obtiene todas las conversaciones activas
   */
  getActiveConversations() {
    const active = [];
    for (const [number, state] of this.conversations.entries()) {
      if (state.status === CONVERSATION_STATUS.ACTIVE) {
        active.push(state);
      }
    }
    return active;
  }

  /**
   * Retorna resumen para dashboard de leads
   */
  getLeadSummaries() {
    const leads = [];
    
    for (const [number, state] of this.conversations.entries()) {
      // Determinar si el último mensaje fue del bot (cliente no respondió)
      const lastMessage = state.messages && state.messages.length > 0 
        ? state.messages[state.messages.length - 1] 
        : null;
      const lastMessageIsBot = lastMessage ? lastMessage.isBot : false;
      
      // Determinar si está en "Fin" (handoff completado)
      const isFinished = state.status === CONVERSATION_STATUS.COMPLETE || 
                        (state.hasDesign && state.phase === PHASES.COMPLETE);
      
      leads.push({
        number,
        status: state.status,
        phase: state.phase,
        startTime: state.startTime,
        lastMessageTime: state.lastMessageTime,
        lastBotMessageTime: state.lastBotResponseTime,
        lastUserMessageText: state.lastUserMessageText || null,
        lastUserMessageTime: state.lastUserMessageTime || null,
        followUpStep: state.lastFollowUpStep || 0,
        followUpSentAt: state.lastFollowUpSent || null,
        hasDesign: state.hasDesign,
        hasSize: state.hasSize,
        material: state.material,
        botMessageCount: state.botMessageCount || 0,
        lastMessageIsBot: lastMessageIsBot, // Último mensaje fue del bot
        isFinished: isFinished, // Pasó a "Fin" (handoff/muestra)
        needsResponse: lastMessageIsBot && state.status === CONVERSATION_STATUS.ACTIVE // Necesita respuesta del cliente
      });
    }
    
    leads.sort((a, b) => {
      const timeA = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
      const timeB = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
      return timeB - timeA;
    });
    
    return leads;
  }

  /**
   * Limpia conversaciones abandonadas (más de 24 horas sin actividad)
   */
  cleanupAbandoned(timeout = 24 * 60 * 60 * 1000) {
    const now = Date.now();
    let cleaned = 0;

    for (const [number, state] of this.conversations.entries()) {
      const lastMessageTime = new Date(state.lastMessageTime).getTime();
      const timeSinceLastMessage = now - lastMessageTime;

      if (timeSinceLastMessage > timeout && state.status === CONVERSATION_STATUS.ACTIVE) {
        state.markAbandoned();
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.saveConversations();
      logger.info(`Limpiadas ${cleaned} conversaciones abandonadas`);
    }

    return cleaned;
  }
}

module.exports = ConversationManager;

