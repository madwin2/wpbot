/**
 * Procesador de mensajes
 * Agrupa mensajes y espera 60s antes de procesar
 */

const logger = require('../utils/logger');
const eventLogger = require('../utils/eventLogger');
const { containsKeywords } = require('../utils/helpers');
const { CHAT_LABELS } = require('../config/constants');

class MessageProcessor {
  constructor(whatsappService, conversationManager, openaiService, mediaProcessor, vendorNotifier) {
    this.whatsappService = whatsappService;
    this.conversationManager = conversationManager;
    this.openaiService = openaiService;
    this.mediaProcessor = mediaProcessor;
    this.vendorNotifier = vendorNotifier;

    // Cola de mensajes pendientes por número
    this.pendingMessages = new Map();
    
    // Timers por número
    this.timers = new Map();
    
    // Timestamps del primer mensaje por número (para calcular tiempo desde el inicio)
    this.firstMessageTimestamps = new Map();
    
    // Conversaciones que están siendo procesadas actualmente (para cancelar si llegan más mensajes)
    this.processingConversations = new Set();

    // Keywords trigger - SOLO mensajes exactos
    // Creando desde bytes UTF-8 y normalizando para evitar problemas de codificación
    const createTrigger = (bytes) => {
      const trigger = Buffer.from(bytes).toString('utf8');
      // Normalizar pasando por Buffer nuevamente para corregir cualquier doble codificación
      return Buffer.from(trigger, 'utf8').toString('utf8');
    };
    
    const defaultKeywords = [
      createTrigger([0xC2, 0xA1, 0x48, 0x6F, 0x6C, 0x61, 0x21, 0x20, 0x51, 0x75, 0x69, 0x65, 0x72, 0x6F, 0x20, 0x6D, 0xC3, 0xA1, 0x73, 0x20, 0x69, 0x6E, 0x66, 0x6F, 0x72, 0x6D, 0x61, 0x63, 0x69, 0xC3, 0xB3, 0x6E, 0x2E]),  // ¡Hola! Quiero más información.
      createTrigger([0xC2, 0xA1, 0x48, 0x6F, 0x6C, 0x61, 0x21, 0x20, 0x4D, 0x65, 0x20, 0x67, 0x75, 0x73, 0x74, 0x61, 0x72, 0xC3, 0xAD, 0x61, 0x20, 0x63, 0x6F, 0x6E, 0x73, 0x65, 0x67, 0x75, 0x69, 0x72, 0x20, 0x6D, 0xC3, 0xA1, 0x73, 0x20, 0x69, 0x6E, 0x66, 0x6F, 0x72, 0x6D, 0x61, 0x63, 0x69, 0xC3, 0xB3, 0x6E, 0x20, 0x73, 0x6F, 0x62, 0x72, 0x65, 0x20, 0x65, 0x73, 0x74, 0x6F, 0x2E]),  // ¡Hola! Me gustaría conseguir más información sobre esto.
      createTrigger([0xC2, 0xBF, 0x43, 0x75, 0xC3, 0xA1, 0x6E, 0x74, 0x6F, 0x20, 0x63, 0x75, 0x65, 0x73, 0x74, 0x61, 0x3F]),  // ¿Cuánto cuesta?
      createTrigger([0xC2, 0xBF, 0x50, 0x72, 0x65, 0x63, 0x69, 0x6F, 0x3F]),  // ¿Precio?
      createTrigger([0xC2, 0xBF, 0x43, 0x75, 0xC3, 0xA1, 0x6E, 0x74, 0x6F, 0x20, 0x73, 0x61, 0x6C, 0x65, 0x3F]),  // ¿Cuánto sale?
      createTrigger([0xC2, 0xBF, 0x4F, 0x70, 0x63, 0x69, 0x6F, 0x6E, 0x65, 0x73, 0x20, 0x64, 0x65, 0x20, 0x65, 0x6E, 0x76, 0xC3, 0xAD, 0x6F, 0x20, 0x64, 0x69, 0x73, 0x70, 0x6F, 0x6E, 0x69, 0x62, 0x6C, 0x65, 0x73, 0x3F])  // ¿Opciones de envío disponibles?
    ];
    this.triggerKeywords = process.env.TRIGGER_KEYWORDS
      ? process.env.TRIGGER_KEYWORDS.split(',').map(k => k.trim())
      : defaultKeywords;
    
    logger.info(`Trigger keywords configurados (SOLO EXACTOS): [${this.triggerKeywords.join(', ')}]`);
    
    // Flag para log detallado (se ejecutará la primera vez que se verifique un trigger)
    this._triggerDetailsLogged = false;

    // Tiempo de espera antes de procesar (ms)
    // Tiempo base: 4 minutos para trigger/primer mensaje, 1 minuto para mensajes adicionales
    this.initialWaitTime = parseInt(process.env.INITIAL_WAIT_TIME) || 240000; // 4 minutos para trigger/primer mensaje
    this.additionalMessageWait = parseInt(process.env.ADDITIONAL_MESSAGE_WAIT) || 60000; // 1 minuto por cada mensaje adicional
    this.messageGroupWait = parseInt(process.env.MESSAGE_GROUP_WAIT) || 60000; // 60s (para compatibilidad, pero no se usa)
    this.responseDelayMin = parseInt(process.env.RESPONSE_DELAY_MIN) || 55000; // 55s
    this.responseDelayMax = parseInt(process.env.RESPONSE_DELAY_MAX) || 65000; // 65s
    this.typingDuration = parseInt(process.env.TYPING_DURATION) || 3000; // 3s

    // Configurar handler de mensajes
    this.whatsappService.onMessage(this.handleMessage.bind(this));
  }

  /**
   * Maneja un mensaje entrante
   */
  async handleMessage(messageData) {
    try {
      const number = this.extractNumber(messageData.from);
      
      // Normalizar número
      const normalizedNumber = this.normalizeNumber(number);
      
      logger.debug(`Mensaje recibido de ${normalizedNumber}`);
      
      // Emitir evento de mensaje recibido
      eventLogger.messageReceived(normalizedNumber, messageData.text, messageData.hasMedia);

      // PRIMERO: Detectar comando /pausar (solo del vendedor)
      if (messageData.text && messageData.text.trim().toLowerCase() === '/pausar') {
        await this.handlePauseCommand(normalizedNumber, messageData);
        return;
      }

      // El seguimiento de leads se maneja automáticamente por LeadFollowUpService

      // PRIMERO: Verificar si la conversación está completada o pausada (antes de cualquier procesamiento)
      // Si está completa o pausada, ignorar completamente el mensaje (excepto si es un trigger que reinicia la conversación)
      const existingState = this.conversationManager.getConversation(normalizedNumber);
      if (existingState && (existingState.status === 'complete' || existingState.status === 'abandoned' || existingState.status === 'paused')) {
        // Verificar si es trigger - solo los triggers pueden reactivar una conversación completada
        const isTrigger = this.isTriggerMessage(messageData.text);
        
        if (!isTrigger) {
          // No es trigger y la conversación está completa/pausada - ignorar completamente
          const reason = existingState.status === 'paused' ? 'conversation_paused' : 'conversation_completed';
          logger.info(`🚫 Mensaje de ${normalizedNumber} ignorado - conversación ${existingState.status} (status: ${existingState.status})`);
          eventLogger.log('message_ignored', `Mensaje ignorado (conversación ${existingState.status}): "${messageData.text.substring(0, 50)}"`, {
            number: normalizedNumber,
            text: messageData.text.substring(0, 100),
            reason: reason,
            status: existingState.status
          });
          // Limpiar cualquier cola o timer residual
          this.pendingMessages.delete(normalizedNumber);
          if (this.timers.has(normalizedNumber)) {
            clearTimeout(this.timers.get(normalizedNumber));
            this.timers.delete(normalizedNumber);
          }
          this.firstMessageTimestamps.delete(normalizedNumber);
          return;
        }
        // Si es trigger, continuar para reactivar la conversación
      }

      // Verificar si es mensaje trigger
      const isTrigger = this.isTriggerMessage(messageData.text);
      
      // Log detallado para debugging
      logger.info(`🔍 Verificando trigger para mensaje: "${messageData.text}" de ${normalizedNumber}`);
      logger.info(`📋 Trigger keywords configurados: [${this.triggerKeywords.join(', ')}]`);
      logger.info(`✅ ¿Es trigger?: ${isTrigger}`);
      
      // Si es trigger, SIEMPRE crear/restablecer conversación (incluso si estaba completada)
      if (isTrigger) {
        const existingState = this.conversationManager.getConversation(normalizedNumber);
        
        if (existingState && (existingState.status === 'complete' || existingState.status === 'abandoned')) {
          // Si había una conversación completada, eliminarla y crear una nueva
          logger.info(`🔄 Conversación previa encontrada (status: ${existingState.status}) para ${normalizedNumber}. Creando nueva conversación.`);
          this.conversationManager.conversations.delete(normalizedNumber);
        }
        
        logger.info(`✅ Mensaje trigger detectado de ${normalizedNumber}: "${messageData.text}"`);
        eventLogger.botActivated(normalizedNumber, messageData.text);
        const state = this.conversationManager.createConversation(normalizedNumber);
        state.addMessage(messageData.text, false);
        state.phase = 'initial';
        
        // Aplicar etiqueta "BOT" cuando se detecta un trigger (incluso si la conversación ya existía)
        // Esto asegura que siempre se etiquete cuando el bot se activa
        if (process.env.ENABLE_WHATSAPP_LABELS === 'true') {
          logger.info(`🏷️ Aplicando etiqueta "BOT" a ${normalizedNumber} (trigger detectado)...`);
          this.whatsappService.addLabel(normalizedNumber, 'BOT').then(success => {
            if (success) {
              logger.info(`✅ Etiqueta "BOT" aplicada correctamente a ${normalizedNumber}`);
            } else {
              logger.warn(`⚠️ Etiqueta "BOT" NO se aplicó en WhatsApp para ${normalizedNumber}`);
            }
          }).catch(err => {
            logger.error(`❌ Error al aplicar etiqueta BOT a ${normalizedNumber}:`, err.message);
          });
        }
        
        // NO enviar saludo inicial automáticamente
        // En su lugar, agregar el trigger a la cola y esperar a procesar todo junto
        // Si el cliente envía más mensajes, todos se procesarán juntos y se generará
        // una respuesta adaptada que considere todo el contexto
        
        // Agregar el trigger a la cola para procesarlo junto con mensajes siguientes
        this.addToPendingQueue(normalizedNumber, messageData);
        
        // Iniciar timer para procesar mensajes agrupados
        // Esperar 2 minutos iniciales, y si llegan más mensajes, se extenderá 1 minuto por cada uno
        this.resetTimer(normalizedNumber, true); // true = es primer mensaje/trigger
        
        logger.info(`Trigger agregado a la cola para ${normalizedNumber}. Esperando 2 minutos iniciales. Si llegan más mensajes, se extenderá 1 minuto por cada uno.`);
        
        return;
      } else if (!this.conversationManager.isActive(normalizedNumber)) {
        // Mensaje recibido pero no es trigger y no hay conversación activa - ignorar
        const keywordsList = this.triggerKeywords.join(', ');
        logger.warn(`❌ Mensaje de ${normalizedNumber} NO contiene trigger keywords. Mensaje: "${messageData.text}". Triggers buscados: ${keywordsList}`);
        eventLogger.log('message_ignored', `Mensaje ignorado (no contiene trigger keywords): "${messageData.text.substring(0, 50)}"`, {
          number: normalizedNumber,
          text: messageData.text.substring(0, 100),
          triggerKeywords: keywordsList,
          message: `El mensaje "${messageData.text}" no contiene ninguno de los triggers: ${keywordsList}`
        });
        return;
      }

      // Si no hay conversación activa (y no era trigger), ignorar completamente
      // Esto incluye números que ya tuvieron handoff (status = 'complete')
      if (!this.conversationManager.isActive(normalizedNumber)) {
        logger.debug(`No hay conversación activa para ${normalizedNumber} (puede estar completada o no existir), ignorando mensaje`);
        eventLogger.log('message_ignored', `Mensaje ignorado (conversación no activa): "${messageData.text.substring(0, 50)}"`, {
          number: normalizedNumber,
          text: messageData.text.substring(0, 100),
          reason: 'conversation_not_active'
        });
        // Limpiar cualquier cola o timer residual si existe
        this.pendingMessages.delete(normalizedNumber);
        if (this.timers.has(normalizedNumber)) {
          clearTimeout(this.timers.get(normalizedNumber));
          this.timers.delete(normalizedNumber);
        }
        this.firstMessageTimestamps.delete(normalizedNumber);
        return;
      }

      // Agregar mensaje a la cola
      this.addToPendingQueue(normalizedNumber, messageData);

      // Reiniciar timer (no es primer mensaje, así que calculará tiempo basado en cantidad de mensajes)
      const messages = this.pendingMessages.get(normalizedNumber) || [];
      const isFirstMessage = messages.length === 1;
      this.resetTimer(normalizedNumber, isFirstMessage);

    } catch (error) {
      logger.error('Error al manejar mensaje:', error);
    }
  }

  /**
   * Agrega mensaje a la cola pendiente
   */
  addToPendingQueue(number, messageData) {
    if (!this.pendingMessages.has(number)) {
      this.pendingMessages.set(number, []);
    }

    this.pendingMessages.get(number).push(messageData);
    logger.debug(`Mensaje agregado a cola para ${number}. Total: ${this.pendingMessages.get(number).length}`);
  }

  /**
   * Reinicia el timer para procesar mensajes
   * Calcula el tiempo de espera basado en:
   * - 2 minutos para trigger/primer mensaje
   * - 1 minuto adicional por cada mensaje adicional
   * El tiempo se calcula desde el primer mensaje, no desde el último
   */
  resetTimer(number, isFirstMessage = false) {
    // Si hay procesamiento en curso, cancelarlo para reiniciar con todos los mensajes
    if (this.processingConversations.has(number)) {
      logger.info(`🔄 Nuevo mensaje recibido durante procesamiento para ${number}. Cancelando procesamiento actual para reiniciar con todos los mensajes.`);
      this.processingConversations.delete(number);
    }
    
    // Cancelar timer anterior si existe
    if (this.timers.has(number)) {
      clearTimeout(this.timers.get(number));
    }

    // Guardar timestamp del primer mensaje si es el primero
    if (isFirstMessage) {
      this.firstMessageTimestamps.set(number, Date.now());
      logger.info(`📅 Timestamp del primer mensaje guardado para ${number}`);
    }

    // Calcular tiempo de espera basado en cantidad de mensajes
    const messages = this.pendingMessages.get(number) || [];
    const messageCount = messages.length;
    
    // Tiempo total desde el primer mensaje: 2 minutos base + 1 minuto por cada mensaje adicional
    // Ejemplo: 3 mensajes = 2 min (base) + 1 min (2do) + 1 min (3ro) = 4 minutos total desde el primer mensaje
    const additionalMessages = messageCount - 1;
    const totalWaitTime = this.initialWaitTime + (additionalMessages * this.additionalMessageWait);
    
    // Calcular cuánto tiempo ha pasado desde el primer mensaje
    const firstMessageTime = this.firstMessageTimestamps.get(number) || Date.now();
    const elapsedTime = Date.now() - firstMessageTime;
    
    // Tiempo restante que debemos esperar
    const remainingWaitTime = Math.max(0, totalWaitTime - elapsedTime);
    
    if (isFirstMessage || messageCount === 1) {
      logger.info(`⏱️ Primer mensaje/trigger para ${number}. Esperando ${totalWaitTime / 1000}s (4 minutos) antes de procesar.`);
    } else {
      logger.info(`⏱️ ${messageCount} mensaje(s) en cola para ${number}. Tiempo total: ${totalWaitTime / 1000}s (4 min base + ${additionalMessages} min adicionales). Tiempo transcurrido: ${(elapsedTime / 1000).toFixed(1)}s. Esperando ${(remainingWaitTime / 1000).toFixed(1)}s más.`);
    }

    // Si ya pasó el tiempo total, procesar inmediatamente
    if (remainingWaitTime <= 0) {
      logger.info(`⏱️ Tiempo de espera completado para ${number}. Procesando inmediatamente.`);
      // Verificar que no esté ya siendo procesado
      if (!this.processingConversations.has(number)) {
        this.processGroupedMessages(number).catch(err => {
          logger.error(`Error al procesar mensajes para ${number}:`, err);
          this.processingConversations.delete(number);
        });
      } else {
        logger.warn(`⚠️ ${number} ya está siendo procesado, ignorando procesamiento inmediato.`);
      }
      return;
    }

    // Crear nuevo timer con el tiempo restante
    const timer = setTimeout(async () => {
      // Limpiar timestamp del primer mensaje
      this.firstMessageTimestamps.delete(number);
      
      // Verificar que no esté ya siendo procesado (evitar duplicados)
      if (this.processingConversations.has(number)) {
        logger.warn(`⚠️ ${number} ya está siendo procesado cuando expiró el timer, ignorando.`);
        this.timers.delete(number);
        return;
      }
      
      // Verificar nuevamente antes de procesar (por si se desactivó durante la espera)
      if (!this.conversationManager.isActive(number)) {
        logger.debug(`Conversación desactivada durante espera para ${number}, cancelando procesamiento`);
        this.pendingMessages.delete(number);
        this.timers.delete(number);
        this.firstMessageTimestamps.delete(number);
        this.processingConversations.delete(number);
        return;
      }
      await this.processGroupedMessages(number);
      this.timers.delete(number);
      this.firstMessageTimestamps.delete(number);
    }, remainingWaitTime);

    this.timers.set(number, timer);
    logger.debug(`Timer reiniciado para ${number} (${(remainingWaitTime / 1000).toFixed(1)}s restantes)`);
  }

  /**
   * Procesa mensajes agrupados de un número
   */
  async processGroupedMessages(number) {
    try {
      // Verificar que no esté ya siendo procesado (evitar duplicados)
      if (this.processingConversations.has(number)) {
        logger.warn(`⚠️ ${number} ya está siendo procesado, ignorando procesamiento duplicado.`);
        return;
      }
      
      // Marcar que esta conversación está siendo procesada
      this.processingConversations.add(number);
      
      // Verificar PRIMERO si la conversación sigue activa
      // Si no está activa (handoff completado, pausada, etc.), ignorar completamente
      const state = this.conversationManager.getConversation(number);
      if (!this.conversationManager.isActive(number)) {
        const status = state ? state.status : 'no existe';
        logger.info(`🚫 Conversación ${status} para ${number}, ignorando mensajes pendientes - NO se enviará respuesta`);
        // Limpiar cola y timer
        this.pendingMessages.delete(number);
        if (this.timers.has(number)) {
          clearTimeout(this.timers.get(number));
          this.timers.delete(number);
        }
        this.firstMessageTimestamps.delete(number);
        this.processingConversations.delete(number);
        return;
      }

      const messages = this.pendingMessages.get(number) || [];
      
      if (messages.length === 0) {
        logger.debug(`No hay mensajes pendientes para ${number}`);
        this.processingConversations.delete(number);
        return;
      }

      logger.info(`Procesando ${messages.length} mensaje(s) agrupado(s) para ${number}`);

      // Limpiar cola ANTES de procesar (para que nuevos mensajes se agreguen a una nueva cola)
      this.pendingMessages.delete(number);

      // Verificar que el estado existe (ya lo obtuvimos antes)
      if (!state) {
        logger.warn(`No se encontró conversación para ${number}`);
        return;
      }

      // Procesar media primero
      const processedMessages = await this.processMedia(messages, state);

      // Detectar si el primer mensaje es un trigger y si hay mensajes adicionales
      // Esto determina si debemos generar una respuesta adaptada o usar el saludo estándar
      const firstMessage = processedMessages[0];
      const isFirstMessageTrigger = firstMessage && this.isTriggerMessage(firstMessage.text || '');
      const hasAdditionalMessages = processedMessages.length > 1;
      let hasTriggerWithAdditionalMessages = false;
      let additionalMessagesCount = 0;
      
      // Si hay trigger + mensajes adicionales, marcar que debe generar respuesta adaptada
      // sin el saludo estándar, considerando todo el contexto
      if (isFirstMessageTrigger && hasAdditionalMessages) {
        logger.info(`📝 Trigger + ${processedMessages.length - 1} mensaje(s) adicional(es) detectado(s) para ${number}. Generando respuesta adaptada que considere todo el contexto.`);
        hasTriggerWithAdditionalMessages = true;
        additionalMessagesCount = processedMessages.length - 1;
        state._hasTriggerWithAdditionalMessages = true;
        state._additionalMessagesCount = additionalMessagesCount;
      } else if (isFirstMessageTrigger && !hasAdditionalMessages) {
        logger.info(`📝 Solo trigger detectado para ${number}. Generando respuesta con saludo inicial estándar.`);
        hasTriggerWithAdditionalMessages = false;
        additionalMessagesCount = 0;
        state._hasTriggerWithAdditionalMessages = false;
        state._additionalMessagesCount = 0;
      } else {
        hasTriggerWithAdditionalMessages = false;
        additionalMessagesCount = 0;
        state._hasTriggerWithAdditionalMessages = false;
        state._additionalMessagesCount = 0;
      }

      // VERIFICAR SI HAY AUDIO - Si hay audio, hacer handoff inmediato sin procesar más
      const hasAudio = processedMessages.some(msg => msg.isAudio === true);
      if (hasAudio) {
        logger.info(`🎤 Audio detectado en mensajes para ${number} - haciendo handoff inmediato`);
        
        // Agregar mensaje al historial indicando que se recibió un audio
        state.addMessage('[El cliente envió un audio]', false);
        
        // Hacer handoff inmediato con nota especial para audio
        const audioHandoffNote = `🎤 Cliente envió un audio\n\nEl cliente envió un mensaje de voz. Revisa el audio en WhatsApp para escuchar el mensaje.`;
        
        // Notificar al vendedor
        await this.vendorNotifier.notify(state, audioHandoffNote);
        
        // Desactivar bot para este número
        this.conversationManager.deactivate(number);
        
        // Limpiar cola y timers pendientes
        this.pendingMessages.delete(number);
        if (this.timers.has(number)) {
          clearTimeout(this.timers.get(number));
          this.timers.delete(number);
        }
        this.processingConversations.delete(number);
        
        // Aplicar etiqueta "Fin"
        logger.info(`🏷️ Verificando sistema de etiquetas para audio: ENABLE_WHATSAPP_LABELS=${process.env.ENABLE_WHATSAPP_LABELS}`);
        if (process.env.ENABLE_WHATSAPP_LABELS === 'true') {
          logger.info(`🏷️ Aplicando etiqueta "Fin" a ${number} (audio recibido)...`);
          this.whatsappService.addLabel(number, 'Fin').then(success => {
            if (success) {
              logger.info(`✅ Etiqueta "Fin" aplicada correctamente a ${number}`);
            } else {
              logger.warn(`⚠️ Etiqueta "Fin" NO se aplicó en WhatsApp para ${number}`);
            }
          }).catch(err => {
            logger.error(`❌ Error al aplicar etiqueta Fin a ${number}:`, err.message);
          });
        }
        
        // Emitir evento de handoff
        const summary = this.vendorNotifier.generateSummary(state);
        const eventLogger = require('../utils/eventLogger');
        eventLogger.handoffCompleted(number, summary, { reason: 'audio_received' });
        
        logger.info(`✅ Handoff completado para ${number} - Audio recibido, vendedor notificado`);
        return;
      }

      // Si hay trigger + mensajes adicionales, NO agregar mensajes al historial todavía
      // porque queremos que OpenAI los procese todos juntos como si fuera la primera interacción
      // Los agregaremos al historial DESPUÉS de generar la respuesta
      if (!hasTriggerWithAdditionalMessages || !hasAdditionalMessages) {
        // Agregar mensajes al historial (evitando duplicados) solo si NO es trigger + mensajes adicionales
      for (const msg of processedMessages) {
        if (msg.text) {
            // Verificar si el mensaje ya está en el historial (comparar con todos los mensajes recientes)
            // Esto evita duplicar mensajes que ya fueron procesados
            const recentMessages = state.messages.slice(-5); // Últimos 5 mensajes
            const isDuplicate = recentMessages.some(existingMsg => {
              // Comparar textos normalizados para detectar duplicados
              const existingText = this.normalizeForComparison(existingMsg.text || '');
              const newText = this.normalizeForComparison(msg.text);
              return existingText === newText && !existingMsg.isBot;
            });
          
          if (!isDuplicate) {
            state.addMessage(msg.text, false);
              logger.debug(`Mensaje agregado al historial: "${msg.text.substring(0, 50)}..."`);
          } else {
              logger.info(`Mensaje duplicado detectado y omitido: "${msg.text.substring(0, 50)}..."`);
          }
        }
        }
      } else {
        logger.info(`⏸️ Trigger + mensajes adicionales detectado. NO agregando mensajes al historial todavía. Se agregarán después de generar la respuesta.`);
      }

      // Analizar contexto con LLM (ahora es async)
      await this.conversationManager.analyzeAndUpdateContext(state, {});

      // Verificar si el mensaje del cliente es un saludo y si debemos evitar saludar de nuevo
      const userMessages = processedMessages.filter(msg => !msg.isBot && msg.text);
      const userText = userMessages.map(msg => msg.text).join(' ');
      const isClientGreeting = this.isGreetingMessage(userText);
      
      // Si hay trigger + mensajes adicionales, NO evitar saludo (debe generar respuesta adaptada con saludo)
      // Solo evitar saludo si ya se envió el saludo inicial en una conversación previa
      const hasGreetingSent = state.lastGreetingSent && state.lastGreetingSent.length > 0;
      const shouldAvoidGreeting = !hasTriggerWithAdditionalMessages && (hasGreetingSent || (isClientGreeting && !this.shouldAllowGreeting(state.lastGreetingSent)));
      
      logger.info(`📋 Estado del saludo para ${number}:`, {
        hasGreetingSent,
        lastGreetingSent: state.lastGreetingSent,
        isClientGreeting,
        shouldAvoidGreeting,
        hasTriggerWithAdditionalMessages,
        additionalMessagesCount,
        userText: userText.substring(0, 50)
      });
      
      if (shouldAvoidGreeting) {
        logger.info(`🚫 Evitando saludar de nuevo para ${number} - ya se envió saludo inicial`);
        // Agregar instrucción al estado para que el prompt lo considere
        state._avoidGreeting = true;
      } else {
        state._avoidGreeting = false;
      }

      // Verificar si llegaron más mensajes durante la generación de respuesta
      // Si es así, cancelar este procesamiento y reiniciar con todos los mensajes
      const newMessagesCount = this.pendingMessages.get(number)?.length || 0;
      if (newMessagesCount > 0) {
        logger.info(`🔄 Llegaron ${newMessagesCount} mensaje(s) nuevo(s) durante generación de respuesta para ${number}. Cancelando y reiniciando con todos los mensajes.`);
        this.processingConversations.delete(number);
        // Reiniciar timer para procesar con todos los mensajes
        this.resetTimer(number);
        return;
      }

      // NUEVA LÓGICA: Usar respuesta.md como base
      let response;
      if (isFirstMessageTrigger) {
        // Es un trigger - usar respuesta.md
        const responseTemplate = this.readResponseTemplate();
        
        if (!responseTemplate) {
          // Fallback: usar OpenAI normal si no se puede leer respuesta.md
          logger.warn(`⚠️ No se pudo leer respuesta.md para ${number}. Usando OpenAI normal como fallback.`);
          response = await this.openaiService.generateResponse(state, processedMessages);
        } else if (hasAdditionalMessages) {
          // Hay mensajes adicionales: adaptar respuesta.md con OpenAI (SOLO mensajes adicionales, sin trigger)
          logger.info(`📝 Trigger con ${processedMessages.length - 1} mensaje(s) adicional(es) detectado. Adaptando respuesta.md con OpenAI para ${number}`);
          response = await this.openaiService.adaptResponseTemplate(responseTemplate, processedMessages, state);
        } else {
          // Solo trigger: usar respuesta.md directamente dividido por \n
          logger.info(`📝 Solo trigger detectado. Usando respuesta.md directamente para ${number}`);
          response = {
            text: responseTemplate,
            hasHandoff: false
          };
        }
      } else {
        // No es trigger: usar OpenAI normal
        response = await this.openaiService.generateResponse(state, processedMessages);
      }

      // Verificar nuevamente si llegaron más mensajes después de generar respuesta
      const finalMessagesCount = this.pendingMessages.get(number)?.length || 0;
      if (finalMessagesCount > 0) {
        logger.info(`🔄 Llegaron ${finalMessagesCount} mensaje(s) nuevo(s) después de generar respuesta para ${number}. Cancelando y reiniciando con todos los mensajes.`);
        this.processingConversations.delete(number);
        // Reiniciar timer para procesar con todos los mensajes
        this.resetTimer(number);
        return;
      }

      // Si había trigger + mensajes adicionales, agregar TODOS los mensajes al historial ahora
      // (después de generar la respuesta, para que OpenAI los procesara todos juntos)
      if (hasTriggerWithAdditionalMessages && hasAdditionalMessages) {
        logger.info(`📝 Agregando trigger + mensajes adicionales al historial después de generar respuesta.`);
        for (const msg of processedMessages) {
          if (msg.text) {
            state.addMessage(msg.text, false);
            logger.debug(`Mensaje agregado al historial: "${msg.text.substring(0, 50)}..."`);
          }
        }
      }

      // Actualizar estado con la respuesta
      state.addMessage(response.text, true);
      
      // Si es la primera respuesta del bot (botMessageCount será 0 antes de incrementar),
      // guardar timestamp del saludo inicial
      const isFirstBotMessage = state.botMessageCount === 0;
      if (isFirstBotMessage) {
        const { getTimestamp } = require('../utils/helpers');
        state.lastGreetingSent = getTimestamp();
        logger.info(`📅 Primera respuesta del bot guardada como saludo inicial para ${number}: ${state.lastGreetingSent}`);
      }
      
      // Incrementar contador de mensajes del bot
      state.incrementBotMessageCount();
      logger.info(`Bot message count para ${number}: ${state.botMessageCount}/4`);

      // Verificar límite de 4 mensajes
      if (state.botMessageCount >= 4) {
        logger.info(`⚠️ Límite de 4 mensajes alcanzado para ${number}. Forzando handoff automático.`);
        this.processingConversations.delete(number);
        await this.handleAutoHandoff(number, state);
        return;
      }

      // Verificar si hay handoff
      if (response.hasHandoff) {
        logger.info(`Handoff detectado para ${number}`);
        this.processingConversations.delete(number);
        await this.handleHandoff(number, state);
      } else {
        // Actualizar estado de conversación
        this.conversationManager.updateConversation(number, {});
        
        // Enviar respuesta con delay humano (esto actualizará el timestamp)
        await this.sendResponse(number, response.text, state);
        
        // Marcar que terminó el procesamiento
        this.processingConversations.delete(number);
      }

    } catch (error) {
      logger.error(`Error al procesar mensajes agrupados para ${number}:`, error);
      
      // Limpiar flag de procesamiento en caso de error
      this.processingConversations.delete(number);
      
      // Enviar mensaje de fallback
      await this.sendFallbackMessage(number);
    }
  }

  /**
   * Lee el archivo respuesta.md y lo retorna como string
   */
  readResponseTemplate() {
    try {
      const path = require('path');
      const fs = require('fs');
      const responsePath = path.join(__dirname, '../../respuesta.md');
      const content = fs.readFileSync(responsePath, 'utf8');
      return content;
    } catch (error) {
      logger.error('Error al leer respuesta.md:', error);
      return null;
    }
  }

  /**
   * Procesa media (imágenes, audios)
   */
  async processMedia(messages, state) {
    const processedMessages = [];

    for (const msg of messages) {
      const processedMsg = { ...msg };

      // Log detallado para debugging de tipos de media
      if (msg.hasMedia) {
        logger.info(`📎 Media detectado para ${state.number}:`, {
          type: msg.type,
          mimetype: msg.media?.mimetype,
          filename: msg.media?.filename,
          hasData: !!msg.media?.data,
          dataLength: msg.media?.data?.length
        });
      }

      if (msg.hasMedia && msg.type === 'image') {
        try {
          logger.info(`🖼️ Procesando imagen para ${state.number}...`);
          
          // Verificar que la imagen tenga datos
          if (!msg.media || !msg.media.data) {
            logger.error(`❌ Imagen sin datos para ${state.number}`, {
              hasMedia: !!msg.media,
              hasData: !!(msg.media && msg.media.data),
              mimetype: msg.media?.mimetype
            });
            throw new Error('Imagen sin datos válidos');
          }
          
          // Verificar si el cliente mencionó que es un logo/diseño en el texto
          const userText = msg.text ? msg.text.toLowerCase() : '';
          const mentionsDesign = /(logo|diseño|diseñ|este es|mi logo|mi diseño|el diseño|el logo)/i.test(userText);
          
          logger.info(`🔍 Analizando imagen para ${state.number} (menciona diseño: ${mentionsDesign})`);
          const analysis = await this.mediaProcessor.processImage(msg.media, state);
          
          if (!analysis) {
            logger.error(`❌ El análisis de imagen retornó null para ${state.number}`);
            throw new Error('No se pudo analizar la imagen');
          }
          
          logger.info(`✅ Imagen analizada para ${state.number}: ${analysis.isDesign ? 'ES diseño' : 'NO es diseño'}`);
          
          // Si el cliente mencionó que es un logo/diseño, considerarlo como diseño
          // O si el análisis confirma que es un diseño
          if (analysis && (analysis.isDesign || mentionsDesign)) {
            this.conversationManager.markDesignReceived(
              state.number,
              'image',
              analysis.description,
              analysis.imagePath
            );
            logger.info(`✅ Diseño confirmado para ${state.number} (imagen ${mentionsDesign ? 'mencionada como logo' : 'analizada como diseño'})`);
          } else if (analysis && !analysis.isDesign && !mentionsDesign) {
            logger.info(`ℹ️ Imagen recibida pero NO es un diseño para ${state.number}`);
          }
        } catch (error) {
          logger.error(`❌ Error crítico al procesar imagen para ${state.number}:`, {
            error: error.message,
            stack: error.stack,
            hasMedia: !!msg.media,
            hasData: !!(msg.media && msg.media.data),
            mimetype: msg.media?.mimetype,
            dataLength: msg.media?.data?.length
          });
          // Re-lanzar el error para que sea manejado por el catch superior
          throw error;
        }
      } else if (msg.hasMedia && (
        msg.type === 'audio' || 
        msg.type === 'ptt' || 
        msg.type === 'voice' ||
        // También verificar por mimetype en caso de que el tipo no sea específico
        (msg.media?.mimetype && (
          msg.media.mimetype.includes('audio') || 
          msg.media.mimetype.includes('ogg') || 
          msg.media.mimetype.includes('opus') ||
          msg.media.mimetype.includes('voice') ||
          msg.media.mimetype.includes('mpeg') ||
          msg.media.mimetype.includes('mp3') ||
          msg.media.mimetype.includes('wav') ||
          msg.media.mimetype.includes('m4a') ||
          msg.media.mimetype.includes('webm')
        ))
      )) {
        // WhatsApp puede usar 'ptt' (push-to-talk) o 'voice' para mensajes de voz
        // También detectamos por mimetype porque a veces el tipo puede ser genérico
        const detectionMethod = (msg.type === 'audio' || msg.type === 'ptt' || msg.type === 'voice') 
          ? `tipo (${msg.type})` 
          : `mimetype (${msg.media?.mimetype})`;
        logger.info(`🎤 Audio/Voz detectado para ${state.number} por ${detectionMethod}`);
        
        // Marcar que se recibió un audio en el estado
        processedMsg.text = '[AUDIO_RECIBIDO]';
        processedMsg.isAudio = true;
        
        // NO transcribir - simplemente hacer handoff inmediato
        logger.info(`📞 Audio recibido - iniciando handoff automático para ${state.number}`);
      }

      processedMessages.push(processedMsg);
    }

    return processedMessages;
  }

  /**
   * Maneja el comando /pausar del vendedor
   */
  async handlePauseCommand(targetNumber, messageData) {
    try {
      // Verificar que sea el vendedor quien envía el comando
      const senderNumber = this.normalizeNumber(this.extractNumber(messageData.from));
      const vendorNumber = process.env.VENDOR_PHONE_NUMBER 
        ? this.normalizeNumber(process.env.VENDOR_PHONE_NUMBER.replace(/\D/g, ''))
        : null;

      if (!vendorNumber || senderNumber !== vendorNumber) {
        // Ignorar si no es el vendedor
        logger.debug(`Comando /pausar ignorado - no es vendedor: ${senderNumber}`);
        return;
      }

      // Obtener conversación del número objetivo
      const conversation = this.conversationManager.getConversation(targetNumber);

      if (!conversation || conversation.status === 'complete') {
        await this.whatsappService.sendMessage(
          messageData.from,
          '⚠️ Esta conversación ya está terminada o no existe.'
        );
        return;
      }

      // Pausar conversación
      const paused = this.conversationManager.pauseConversation(targetNumber);

      if (!paused) {
        await this.whatsappService.sendMessage(
          messageData.from,
          '❌ Error al pausar la conversación.'
        );
        return;
      }

      // Limpiar timers y colas INMEDIATAMENTE (antes de cualquier otra cosa)
      // Esto previene que se procesen mensajes pendientes después de pausar
      this.pendingMessages.delete(targetNumber);
      if (this.timers.has(targetNumber)) {
        clearTimeout(this.timers.get(targetNumber));
        this.timers.delete(targetNumber);
        logger.info(`⏹️ Timer y cola limpiados para ${targetNumber} después de pausar`);
      }
      this.firstMessageTimestamps.delete(targetNumber);

      // Confirmar al vendedor (solo al vendedor, NO al cliente)
      await this.whatsappService.sendMessage(
        messageData.from,
        '✅ Bot pausado. Ahora podés tomar el control de la conversación.'
      );
      
      logger.info(`✅ Bot pausado para ${targetNumber}. NO se enviarán más mensajes automáticos.`);

      // Aplicar etiqueta "Fin" cuando se pausa manualmente
      logger.info(`🏷️ Verificando sistema de etiquetas para pausa: ENABLE_WHATSAPP_LABELS=${process.env.ENABLE_WHATSAPP_LABELS}`);
      if (process.env.ENABLE_WHATSAPP_LABELS === 'true') {
        logger.info(`🏷️ Aplicando etiqueta "Fin" a ${targetNumber} (pausa manual)...`);
        this.whatsappService.addLabel(targetNumber, 'Fin').then(success => {
          if (success) {
            logger.info(`✅ Etiqueta "Fin" aplicada correctamente a ${targetNumber}`);
          } else {
            logger.warn(`⚠️ Etiqueta "Fin" NO se aplicó en WhatsApp para ${targetNumber}`);
          }
        }).catch(err => {
          logger.error(`❌ Error al aplicar etiqueta Fin a ${targetNumber}:`, err.message);
        });
      }

      logger.info(`✋ Conversación pausada manualmente: ${targetNumber}`);
      
      // Emitir evento
      eventLogger.log('conversation_paused', `Conversación pausada por comando del vendedor`, {
        number: targetNumber,
        pausedBy: 'vendor_command'
      });
    } catch (error) {
      logger.error('Error al manejar comando /pausar:', error);
    }
  }

  /**
   * Genera nota de handoff automático cuando se alcanza el límite de mensajes
   */
  generateHandoffNote(state) {
    const items = [];

    if (!state.hasDesign) {
      items.push('❌ Falta diseño/logo');
    } else {
      items.push('✅ Tiene diseño');
      if (state.designType) {
        items.push(`   Tipo: ${state.designType}`);
      }
    }

    if (!state.hasSize) {
      items.push('❌ Falta medida aproximada');
    } else {
      items.push(`✅ Medida: ${state.sizeValue || 'mencionada'}`);
    }

    if (state.material) {
      items.push(`📦 Material: ${state.material}`);
    }

    if (state.useCase) {
      items.push(`💼 Uso: ${state.useCase}`);
    }

    return `🤖 Bot alcanzó límite de mensajes (4)

Estado de la conversación:
${items.join('\n')}

⚠️ Cliente necesita atención personalizada.`;
  }

  /**
   * Maneja handoff automático cuando se alcanza el límite de 4 mensajes
   */
  async handleAutoHandoff(number, state) {
    try {
      // Generar nota de handoff
      const handoffNote = this.generateHandoffNote(state);

      // Notificar al vendedor con nota personalizada
      await this.vendorNotifier.notify(state, handoffNote);

      // Desactivar bot para este número
      this.conversationManager.deactivate(number);

      // Limpiar cola y timers pendientes
      this.pendingMessages.delete(number);
      if (this.timers.has(number)) {
        clearTimeout(this.timers.get(number));
        this.timers.delete(number);
      }
      this.firstMessageTimestamps.delete(number);

      // Desactivar bot cuando se alcanza el límite
      this.conversationManager.deactivate(number);

      // Aplicar etiqueta "Fin" cuando se alcanza el límite de mensajes
      logger.info(`🏷️ Verificando sistema de etiquetas para handoff automático: ENABLE_WHATSAPP_LABELS=${process.env.ENABLE_WHATSAPP_LABELS}`);
      if (process.env.ENABLE_WHATSAPP_LABELS === 'true') {
        logger.info(`🏷️ Aplicando etiqueta "Fin" a ${number} (límite de mensajes alcanzado)...`);
        this.whatsappService.addLabel(number, 'Fin').then(success => {
          if (success) {
            logger.info(`✅ Etiqueta "Fin" aplicada correctamente a ${number}`);
          } else {
            logger.warn(`⚠️ Etiqueta "Fin" NO se aplicó en WhatsApp para ${number}`);
          }
        }).catch(err => {
          logger.error(`❌ Error al aplicar etiqueta Fin a ${number}:`, err.message);
        });
      }

      // NO enviar mensaje al cliente - el bot simplemente finaliza sin mensaje adicional

      logger.info(`Handoff automático completado para ${number} (límite de 4 mensajes alcanzado)`);

      // Emitir evento
      const summary = this.vendorNotifier.generateSummary(state);
      eventLogger.handoffCompleted(number, summary, { reason: 'message_limit_reached' });
    } catch (error) {
      logger.error('Error al manejar handoff automático:', error);
    }
  }

  /**
   * Maneja el handoff al vendedor
   */
  async handleHandoff(number, state) {
    try {
      // Notificar al vendedor
      await this.vendorNotifier.notify(state);

      // Desactivar bot para este número (ANTES de enviar respuesta)
      this.conversationManager.deactivate(number);

      // Limpiar cola y timers pendientes para este número
      this.pendingMessages.delete(number);
      if (this.timers.has(number)) {
        clearTimeout(this.timers.get(number));
        this.timers.delete(number);
        logger.debug(`Timer cancelado para ${number} después de handoff`);
      }
      this.firstMessageTimestamps.delete(number);

      // Desactivar bot después del handoff
      this.conversationManager.deactivate(number);

      // Aplicar etiqueta según si tiene diseño completo o no
      logger.info(`🏷️ Verificando sistema de etiquetas para handoff: ENABLE_WHATSAPP_LABELS=${process.env.ENABLE_WHATSAPP_LABELS}, hasDesign=${state.hasDesign}`);
      if (process.env.ENABLE_WHATSAPP_LABELS === 'true') {
        const labelName = state.hasDesign ? 'Hacer Muestra' : 'Fin';
        logger.info(`🏷️ Aplicando etiqueta "${labelName}" a ${number}...`);
        this.whatsappService.addLabel(number, labelName).then(success => {
          if (success) {
            logger.info(`✅ Etiqueta "${labelName}" aplicada correctamente a ${number}`);
          } else {
            logger.warn(`⚠️ Etiqueta "${labelName}" NO se aplicó en WhatsApp para ${number}`);
          }
        }).catch(err => {
          logger.error(`❌ Error al aplicar etiqueta ${labelName} a ${number}:`, err.message);
        });
      }

      // NO enviar mensaje final al cliente - el bot simplemente finaliza sin mensaje adicional
      
      logger.info(`Handoff completado para ${number} - Bot desactivado permanentemente`);
      
      // Emitir evento de handoff completado
      const summary = this.vendorNotifier.generateSummary(state);
      eventLogger.handoffCompleted(number, summary);
    } catch (error) {
      logger.error('Error al manejar handoff:', error);
    }
  }

  /**
   * Divide un texto largo en múltiples mensajes (máximo 3)
   * Divide SOLO en puntos finales de oración (., !, ?) seguidos de espacio
   * NUNCA corta palabras o frases a la mitad
   * Límite: 120 caracteres por mensaje (puede extenderse hasta 200 para encontrar punto)
   */
  splitLongMessage(text, maxMessages = 3) {
    if (!text || text.length <= 120) {
      return [text]; // Mensaje corto, no dividir
    }

    const messages = [];
    const maxLength = 120; // Longitud ideal por mensaje
    const maxExtendedLength = 200; // Longitud máxima extendida para buscar punto de corte
    
    let remainingText = text.trim();
    
    while (remainingText && messages.length < maxMessages - 1) {
      // Si el texto restante es corto, agregarlo completo
      if (remainingText.length <= maxLength) {
        messages.push(remainingText);
        remainingText = '';
        break;
      }
      
      // Buscar punto de corte SOLO en finales de oración (., !, ?) seguidos de espacio
      // Buscar desde maxLength hacia adelante (hasta maxExtendedLength) para encontrar el siguiente punto
      let cutPoint = -1;
      const searchStart = maxLength;
      const searchEnd = Math.min(maxExtendedLength, remainingText.length);
      
      // Buscar el PRIMER punto de final de oración después del límite ideal
      // Patrón: punto/exclamación/interrogación seguido de espacio (o fin de texto)
      for (let i = searchStart; i <= searchEnd; i++) {
        const char = remainingText[i];
        const nextChar = remainingText[i + 1];
        
        // Si encontramos . ! o ? seguido de espacio o fin de texto
        if ((char === '.' || char === '!' || char === '?') && 
            (i === remainingText.length - 1 || nextChar === ' ' || nextChar === '\n')) {
          // Incluir el punto y el espacio siguiente (si existe)
          cutPoint = i + 1;
          // Si hay espacio después, incluirlo también
          if (nextChar === ' ') {
            cutPoint = i + 2;
          }
          break;
        }
      }
      
      // Si no encontró punto en el rango extendido, buscar hacia atrás desde maxLength
      if (cutPoint === -1) {
        // Buscar el ÚLTIMO punto antes del límite ideal
        for (let i = searchStart - 1; i >= 50; i--) {
          const char = remainingText[i];
          const nextChar = remainingText[i + 1];
          
          if ((char === '.' || char === '!' || char === '?') && 
              (i === remainingText.length - 1 || nextChar === ' ' || nextChar === '\n')) {
            cutPoint = i + 1;
            if (nextChar === ' ') {
              cutPoint = i + 2;
            }
            break;
          }
        }
      }
      
      // Si aún no encontró punto, NO cortar - dejar el mensaje completo
      // Esto evita cortar palabras o frases a la mitad
      if (cutPoint === -1) {
        // Si el mensaje es muy largo (más de maxExtendedLength), forzar corte en el último punto disponible
        if (remainingText.length > maxExtendedLength) {
          // Buscar cualquier punto en todo el texto
          const lastPoint = remainingText.lastIndexOf('.');
          const lastExclamation = remainingText.lastIndexOf('!');
          const lastQuestion = remainingText.lastIndexOf('?');
          const lastSentenceEnd = Math.max(lastPoint, lastExclamation, lastQuestion);
          
          if (lastSentenceEnd > 50) {
            cutPoint = lastSentenceEnd + 1;
            if (remainingText[cutPoint] === ' ') {
              cutPoint++;
            }
          } else {
            // Si no hay ningún punto, dejar el mensaje completo (será un mensaje largo)
            messages.push(remainingText);
            remainingText = '';
            break;
          }
        } else {
          // Si no es tan largo, dejar el mensaje completo
          messages.push(remainingText);
          remainingText = '';
          break;
        }
      }
      
      // Extraer fragmento hasta el punto de corte
      const fragment = remainingText.substring(0, cutPoint).trim();
      remainingText = remainingText.substring(cutPoint).trim();
      
      // Agregar fragmento a los mensajes
      if (fragment) {
        messages.push(fragment);
      }
    }
    
    // Agregar mensaje final si queda algo
    if (remainingText) {
      messages.push(remainingText.trim());
    }

    return messages.length > 0 ? messages : [text];
  }

  /**
   * Envía respuesta al cliente (puede dividir en múltiples mensajes si es muy largo)
   */
  async sendResponse(number, text, state = null) {
    try {
      // Validar que el texto no esté vacío
      if (!text || typeof text !== 'string' || text.trim().length === 0) {
        logger.error(`Intento de enviar mensaje vacío a ${number}. Enviando mensaje de fallback.`);
        await this.sendFallbackMessage(number);
        return;
      }
      
      // Primero dividir por doble salto de línea (\n\n) - cada bloque será un mensaje separado
      const blocks = text.split(/\n\s*\n/).map(block => block.trim()).filter(block => block.length > 0);
      
      // Si hay bloques, usar esos; si no, dividir por longitud
      let messageParts = [];
      if (blocks.length > 1) {
        // Hay múltiples bloques, cada uno será un mensaje
        messageParts = blocks;
        logger.info(`📝 Dividiendo respuesta en ${blocks.length} mensajes por doble salto de línea (\n\n)`);
      } else {
        // No hay doble saltos de línea, dividir por longitud si es muy largo
        messageParts = this.splitLongMessage(text, 3);
      }
      
      for (let i = 0; i < messageParts.length; i++) {
        const part = messageParts[i];
        
        // Simular "escribiendo..." solo antes del primer mensaje
        if (i === 0) {
          await this.whatsappService.sendTyping(number, this.typingDuration);
          
          // Delay aleatorio para parecer humano
          const delay = Math.floor(
            Math.random() * (this.responseDelayMax - this.responseDelayMin + 1)
          ) + this.responseDelayMin;
          
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          // Entre mensajes, delay más corto (2-5 segundos)
          const shortDelay = Math.floor(Math.random() * 3000) + 2000;
          await new Promise(resolve => setTimeout(resolve, shortDelay));
        }

        // Enviar mensaje
        await this.whatsappService.sendMessage(number, part);
        eventLogger.messageSent(number, part);
        
        logger.info(`Mensaje ${i + 1}/${messageParts.length} enviado a ${number}`);
      }
      
      // Guardar timestamp de la última respuesta del bot (solo si se proporciona el state)
      if (state) {
        const { getTimestamp } = require('../utils/helpers');
        state.lastBotResponseTime = getTimestamp();
        this.conversationManager.saveConversations();
        logger.info(`📅 Timestamp de respuesta del bot guardado para ${number}: ${state.lastBotResponseTime}`);
      }
      
      logger.info(`Respuesta completa enviada a ${number} (${messageParts.length} parte(s))`);
    } catch (error) {
      logger.error(`Error al enviar respuesta a ${number}:`, error);
      throw error;
    }
  }

  /**
   * Envía mensaje de saludo inicial (FASE 1) cuando se activa el bot
   * Dividido en 3 mensajes: Saludo, Info 1, Info 2
   */
  async sendInitialGreeting(number, conversationState) {
    try {
      // Variaciones del saludo inicial dividido en 3 partes
      const greetingVariations = [
        {
          saludo: "Hola! Cómo estás? Mi nombre es Julian, un gusto 😊",
          info1: "Qué bueno que te gusten nuestros sellos! Son de bronce, mecanizados con CNC para máxima precisión.",
          info2: "Se pueden usar en Madera, Cuero, Lacre, Alimentos, Hielo, etc. ¿En qué querías usarlo? Así te puedo orientar mejor"
        },
        {
          saludo: "Hola! Qué tal? Soy Julian, un gusto 😊",
          info1: "Genial que te interesen nuestros sellos! Son de bronce, mecanizados con CNC para máxima precisión.",
          info2: "Funcionan en Madera, Cuero, Lacre, Alimentos, Hielo, y más. ¿Para qué material lo pensabas usar?"
        },
        {
          saludo: "Hola! Cómo va? Mi nombre es Julian, un gusto 😊",
          info1: "Bárbaro que te gusten nuestros sellos! Están hechos de bronce, mecanizados con CNC para máxima precisión.",
          info2: "Los podés usar en Madera, Cuero, Lacre, Alimentos, Hielo, entre otros. ¿En qué querías usarlo? Así te puedo ayudar mejor"
        }
      ];
      
      // Seleccionar variación aleatoria
      const greeting = greetingVariations[Math.floor(Math.random() * greetingVariations.length)];
      
      // Mensaje completo para guardar en el estado
      const fullMessage = `${greeting.saludo}\n\n${greeting.info1}\n\n${greeting.info2}`;
      
      // Simular "escribiendo..." antes del primer mensaje
      await this.whatsappService.sendTyping(number, this.typingDuration);
      
      // Delay aleatorio antes del primer mensaje
      const delay = Math.floor(Math.random() * (this.responseDelayMax - this.responseDelayMin + 1)) + this.responseDelayMin;
      await new Promise(resolve => setTimeout(resolve, delay));
      
      // Mensaje 1: Saludo
      await this.whatsappService.sendMessage(number, greeting.saludo);
      eventLogger.messageSent(number, greeting.saludo);
      logger.info(`Mensaje 1/3 (saludo) enviado a ${number}`);
      
      // Delay corto entre mensajes (2-4 segundos)
      const shortDelay1 = Math.floor(Math.random() * 2000) + 2000;
      await new Promise(resolve => setTimeout(resolve, shortDelay1));
      
      // Mensaje 2: Info 1
      await this.whatsappService.sendMessage(number, greeting.info1);
      eventLogger.messageSent(number, greeting.info1);
      logger.info(`Mensaje 2/3 (info1) enviado a ${number}`);
      
      // Delay corto entre mensajes (2-4 segundos)
      const shortDelay2 = Math.floor(Math.random() * 2000) + 2000;
      await new Promise(resolve => setTimeout(resolve, shortDelay2));
      
      // Mensaje 3: Info 2
      await this.whatsappService.sendMessage(number, greeting.info2);
      eventLogger.messageSent(number, greeting.info2);
      logger.info(`Mensaje 3/3 (info2) enviado a ${number}`);
      
      // Guardar mensaje completo del bot en el estado
      conversationState.addMessage(fullMessage, true);
      
      // Guardar timestamp del saludo enviado
      const { getTimestamp } = require('../utils/helpers');
      conversationState.lastGreetingSent = getTimestamp();
      logger.info(`📅 Saludo inicial enviado a ${number} - timestamp guardado: ${conversationState.lastGreetingSent}`);
      
      // Incrementar contador de mensajes del bot (el saludo inicial cuenta como 1 mensaje)
      conversationState.incrementBotMessageCount();
      logger.info(`Saludo inicial enviado. Bot message count: ${conversationState.botMessageCount}/4`);
      
      this.conversationManager.saveConversations();
      
      logger.info(`Mensaje de saludo inicial completo enviado a ${number} (3 partes)`);
    } catch (error) {
      logger.error(`Error al enviar saludo inicial a ${number}:`, error);
      // En caso de error, intentar fallback
      await this.sendFallbackMessage(number);
    }
  }

  /**
   * Envía mensaje de fallback en caso de error
   */
  async sendFallbackMessage(number) {
    try {
      const fallbackText = 'Disculpá, tuve un problema técnico. Te contacto en un momento! Mientras tanto podés escribirme cualquier duda 😊';
      await this.whatsappService.sendMessage(number, fallbackText);
    } catch (error) {
      logger.error('Error al enviar mensaje de fallback:', error);
    }
  }

  /**
   * Normaliza texto para comparación (remueve problemas de codificación)
   * Maneja diferentes codificaciones de caracteres especiales españoles
   */
  normalizeForComparison(text) {
    if (!text) return '';
    
    // Convertir a string si no lo es
    let normalized = String(text);
    
    // PRIMERO: Convertir a Buffer y volver a string para normalizar codificación
    // Esto corrige problemas de doble codificación UTF-8
    try {
      const buffer = Buffer.from(normalized, 'utf8');
      normalized = buffer.toString('utf8');
    } catch (e) {
      // Si falla, usar el texto original
    }
    
    // SEGUNDO: Corregir problemas comunes de codificación UTF-8 mal interpretado
    normalized = normalized
      .replace(/Â¿/g, '¿')           // UTF-8 mal interpretado como Latin-1
      .replace(/Â¡/g, '¡')           // UTF-8 mal interpretado como Latin-1
      .replace(/\uFF1F/g, '?')       // ？ (full-width question mark) -> normal
      .replace(/\uFF01/g, '!');     // ！ (full-width exclamation) -> normal
    
    // TERCERO: Normalizar caracteres Unicode a forma canónica compuesta (NFC)
    // Esto unifica caracteres que pueden tener múltiples representaciones
    normalized = normalized.normalize('NFC');
    
    // CUARTO: Normalizar espacios múltiples a uno solo y espacios no separables
    normalized = normalized.replace(/[\s\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/g, ' ');
    
    // QUINTO: Trim y lowercase
    normalized = normalized.trim().toLowerCase();
    
    return normalized;
  }
  
  /**
   * Limpia texto quitando signos y espacios para comparación flexible
   */
  sanitizeForTrigger(text) {
    const normalized = this.normalizeForComparison(text);
    
    return normalized
      // Quitar signos de apertura y cierre comunes
      .replace(/^[¡¿\s]+/g, '')
      .replace(/[¡¿\s]+$/g, '')
      // Remover signos de puntuación frecuentes
      .replace(/[¡!¿?\.,;:"'«»“”‘’]/g, '')
      // Colapsar espacios restantes
      .replace(/\s+/g, ' ')
      .trim();
  }
  
  /**
   * Compara dos textos de manera robusta, manejando diferentes codificaciones
   */
  compareTexts(text1, text2) {
    const norm1 = this.normalizeForComparison(text1);
    const norm2 = this.normalizeForComparison(text2);
    
    // Comparación directa
    if (norm1 === norm2) {
      return true;
    }
    
    // Comparación byte a byte después de normalización adicional
    const bytes1 = Buffer.from(norm1, 'utf8').toString('utf8');
    const bytes2 = Buffer.from(norm2, 'utf8').toString('utf8');
    if (bytes1 === bytes2) {
      return true;
    }
    
    // Comparación sanitizada (ignorando signos de puntuación y espacios)
    const sanitized1 = this.sanitizeForTrigger(text1);
    const sanitized2 = this.sanitizeForTrigger(text2);
    if (sanitized1 && sanitized1 === sanitized2) {
      logger.info(`  ✅ Coincidencia flexible (sanitizada): "${sanitized1}"`);
      return true;
    }
    
    return false;
  }
  
  /**
   * Extrae palabras clave importantes de un texto (ignora artículos, preposiciones, etc.)
   */
  extractKeyWords(text) {
    if (!text) return [];
    
    // Palabras a ignorar (artículos, preposiciones, etc.)
    const stopWords = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 
                               'de', 'del', 'a', 'al', 'en', 'por', 'para', 'con', 
                               'sobre', 'entre', 'hasta', 'desde', 'hacia', 'según',
                               'que', 'quien', 'cual', 'cuando', 'donde', 'como',
                               'me', 'te', 'se', 'le', 'nos', 'os', 'les',
                               'mi', 'tu', 'su', 'nuestro', 'vuestro', 'su',
                               'este', 'ese', 'aquel', 'esta', 'esa', 'aquella',
                               'más', 'mas', 'menos', 'muy', 'mucho', 'poco']);
    
    // Normalizar y dividir en palabras
    const normalized = this.normalizeForComparison(text);
    const words = normalized
      .split(/\s+/)
      .map(w => w.replace(/[.,!?;:()\[\]{}'"]/g, '')) // Remover puntuación
      .filter(w => w.length > 2 && !stopWords.has(w)); // Filtrar palabras cortas y stop words
    
    return words;
  }

  /**
   * Verifica si un mensaje es trigger
   * SOLO acepta coincidencias EXACTAS (case-insensitive, preservando signos de puntuación)
   */
  isTriggerMessage(text) {
    if (!text) return false;
    
    // Log detallado de triggers la primera vez (para debugging de codificación)
    if (!this._triggerDetailsLogged) {
      this.triggerKeywords.forEach((keyword, index) => {
        const normalized = this.normalizeForComparison(keyword);
        const hex = Buffer.from(keyword, 'utf8').toString('hex');
        logger.info(`  Trigger ${index + 1}: "${keyword}" -> normalizado: "${normalized}" -> hex: ${hex}`);
        
        // Mostrar códigos de caracteres especiales
        const specialChars = [];
        for (let i = 0; i < keyword.length; i++) {
          const char = keyword[i];
          const code = char.charCodeAt(0);
          if (code > 127 || char === '¡' || char === '¿') {
            specialChars.push(`'${char}'(${code.toString(16)})`);
          }
        }
        if (specialChars.length > 0) {
          logger.info(`    Caracteres especiales: ${specialChars.join(', ')}`);
        }
      });
      this._triggerDetailsLogged = true;
    }
    
    const normalizedText = text.trim();
    const sanitizedText = this.sanitizeForTrigger(normalizedText);
    
    logger.info(`🔍 Verificando trigger EXACTO. Mensaje: "${normalizedText}"`);
    logger.info(`📋 Triggers configurados: [${this.triggerKeywords.join(', ')}]`);
    
    // SOLO verificar coincidencia exacta (case-insensitive, normalizando codificación)
    const exactMatch = this.triggerKeywords.some(keyword => {
      const normalizedKeyword = keyword.trim();
      
      // PRIMERO: Comparación por bytes hexadecimales (más robusta para problemas de codificación)
      try {
        // Función para corregir doble codificación UTF-8
        const fixDoubleEncoding = (hexString) => {
          // Si tiene doble codificación (empieza con c382c2), corregirlo
          // c382c2bf -> c2bf (corregir doble codificación de ¿)
          // c382c2a1 -> c2a1 (corregir doble codificación de ¡)
          if (hexString.startsWith('c382c2')) {
            // Remover el prefijo de doble codificación
            let corrected = hexString.replace(/^c382c2/g, 'c2');
            // También corregir otros casos de doble codificación en el medio
            corrected = corrected.replace(/c382c2/g, 'c2');
            corrected = corrected.replace(/c383c2/g, 'c3');
            return corrected;
          }
          return hexString;
        };
        
        // Obtener bytes hexadecimales de ambos textos
        let textBytesHex = Buffer.from(normalizedText, 'utf8').toString('hex');
        let keywordBytesHex = Buffer.from(normalizedKeyword, 'utf8').toString('hex');
        
        // Corregir doble codificación en AMBOS textos
        textBytesHex = fixDoubleEncoding(textBytesHex);
        keywordBytesHex = fixDoubleEncoding(keywordBytesHex);
        
        // Comparar bytes hexadecimales después de corregir
        if (textBytesHex === keywordBytesHex) {
          logger.info(`✅ Coincidencia EXACTA (bytes hex corregidos): "${normalizedText}" === "${normalizedKeyword}"`);
          return true;
        }
        
        // También normalizar ambos y comparar
        const textNormalized = this.normalizeForComparison(normalizedText);
        const keywordNormalized = this.normalizeForComparison(normalizedKeyword);
        
        // Log detallado para debugging
        logger.info(`  Comparando: "${normalizedText}" (normalizado: "${textNormalized}") vs "${normalizedKeyword}" (normalizado: "${keywordNormalized}")`);
        logger.info(`  Bytes texto: ${textBytesHex}`);
        logger.info(`  Bytes trigger: ${keywordBytesHex}`);
        
        // Comparación normalizada
        if (textNormalized === keywordNormalized) {
          logger.info(`✅ Coincidencia EXACTA (normalizada): "${normalizedText}" === "${normalizedKeyword}"`);
          return true;
        }
      } catch (e) {
        logger.warn(`Error en comparación por bytes: ${e.message}`);
      }
      
      // SEGUNDO: Comparación normalizada tradicional
      const textNormalized = this.normalizeForComparison(normalizedText);
      const keywordNormalized = this.normalizeForComparison(normalizedKeyword);
      
      if (textNormalized === keywordNormalized) {
        logger.info(`✅ Coincidencia EXACTA (normalizada tradicional): "${normalizedText}" === "${normalizedKeyword}"`);
        return true;
      }
      
      // TERCERO: Comparación directa sin normalización
      const textLower = normalizedText.toLowerCase();
      const keywordLower = normalizedKeyword.toLowerCase();
      if (textLower === keywordLower) {
        logger.info(`✅ Coincidencia EXACTA (directa): "${normalizedText}" === "${normalizedKeyword}"`);
        return true;
      }
      
      // CUARTO: Comparación sanitizada (ignorando signos/puntuación)
      const keywordSanitized = this.sanitizeForTrigger(normalizedKeyword);
      if (sanitizedText && keywordSanitized && sanitizedText === keywordSanitized) {
        logger.info(`✅ Coincidencia EXACTA (sanitizada): "${sanitizedText}" === "${keywordSanitized}"`);
        return true;
      }
      
      // QUINTO: Comparación por palabras clave principales (fallback más flexible)
      const textWords = this.extractKeyWords(textNormalized);
      const keywordWords = this.extractKeyWords(keywordNormalized);
      
      if (textWords.length > 0 && keywordWords.length > 0) {
        const matchingWords = keywordWords.filter(word => textWords.includes(word));
        // Si al menos el 70% de las palabras clave coinciden
        if (matchingWords.length >= Math.ceil(keywordWords.length * 0.7)) {
          logger.info(`✅ Coincidencia por palabras clave (${matchingWords.length}/${keywordWords.length}): "${textWords.join(', ')}" contiene "${matchingWords.join(', ')}"`);
          return true;
        }
      }
      
      // Si no coincide, mostrar diferencias para debugging
      if (textNormalized.length !== keywordNormalized.length) {
        logger.info(`  ❌ Longitudes diferentes: ${textNormalized.length} vs ${keywordNormalized.length}`);
        logger.info(`     Texto recibido (bytes): ${Buffer.from(normalizedText, 'utf8').toString('hex')}`);
        logger.info(`     Trigger esperado (bytes): ${Buffer.from(normalizedKeyword, 'utf8').toString('hex')}`);
      } else {
        // Encontrar primera diferencia
        for (let i = 0; i < textNormalized.length; i++) {
          if (textNormalized[i] !== keywordNormalized[i]) {
            logger.info(`  ❌ Diferencia en posición ${i}: "${textNormalized[i]}" (charCode: ${textNormalized.charCodeAt(i)}, hex: ${textNormalized.charCodeAt(i).toString(16)}) vs "${keywordNormalized[i]}" (charCode: ${keywordNormalized.charCodeAt(i)}, hex: ${keywordNormalized.charCodeAt(i).toString(16)})`);
            break;
          }
        }
      }
      
      logger.info(`  Texto sanitizado recibido: "${sanitizedText}"`);
      logger.info(`  Trigger sanitizado: "${keywordSanitized}"`);
      
      return false;
    });
    
    if (exactMatch) {
      return true;
    }
    
    logger.warn(`❌ No se encontró coincidencia EXACTA para: "${normalizedText}"`);
    logger.warn(`   Texto normalizado: "${this.normalizeForComparison(normalizedText)}"`);
    logger.warn(`   Texto sanitizado: "${sanitizedText}"`);
    logger.warn(`   Texto recibido (hex): ${Buffer.from(normalizedText, 'utf8').toString('hex')}`);
    logger.warn(`   Triggers disponibles: ${this.triggerKeywords.map(k => `"${this.normalizeForComparison(k)}"`).join(', ')}`);
    logger.warn(`   Triggers (hex): ${this.triggerKeywords.map(k => Buffer.from(k, 'utf8').toString('hex')).join(', ')}`);
    return false;
  }

  /**
   * Extrae número de un ID de WhatsApp
   */
  extractNumber(whatsappId) {
    if (!whatsappId) return null;
    return whatsappId.replace('@c.us', '');
  }

  /**
   * Normaliza un número de teléfono
   */
  normalizeNumber(number) {
    if (!number) return null;
    // Remover @c.us si existe
    let normalized = number.replace('@c.us', '');
    // Normalizar formato
    return normalized;
  }

  /**
   * Detecta si un mensaje del cliente es un saludo
   */
  isGreetingMessage(text) {
    if (!text) return false;
    
    const normalized = this.normalizeForComparison(text);
    const greetingPatterns = [
      /^hola/i,
      /^buenos\s+d[ií]as/i,
      /^buenas\s+tardes/i,
      /^buenas\s+noches/i,
      /^buen\s+d[ií]a/i,
      /^buena\s+tarde/i,
      /^buena\s+noche/i,
      /^que\s+tal/i,
      /^como\s+estas/i,
      /^como\s+est[aá]s/i,
      /^como\s+va/i,
      /^saludos/i,
      /^hola\s+que\s+tal/i,
      /^hola\s+como\s+estas/i,
      /^hola\s+como\s+est[aá]s/i
    ];
    
    return greetingPatterns.some(pattern => pattern.test(normalized));
  }

  /**
   * Verifica si han pasado más de 24 horas desde el último saludo
   */
  shouldAllowGreeting(lastGreetingSent) {
    if (!lastGreetingSent) return true; // Si nunca se saludó, permitir
    
    const now = Date.now();
    const lastGreeting = new Date(lastGreetingSent).getTime();
    const hoursSinceGreeting = (now - lastGreeting) / (1000 * 60 * 60);
    
    return hoursSinceGreeting >= 24; // Permitir saludar si pasaron 24 horas o más
  }

  /**
   * Verifica si pasaron 24 horas desde la última respuesta del bot y envía mensaje de seguimiento
   * Solo si la conversación sigue activa y no ha pasado a otra etapa
   */
  async checkAndSendFollowUp(number) {
    try {
      const state = this.conversationManager.getConversation(number);
      
      // Solo verificar si hay conversación activa y tiene timestamp de respuesta del bot
      if (!state || !this.conversationManager.isActive(number)) {
        return; // No hay conversación activa o no tiene timestamp
      }
      
      if (!state.lastBotResponseTime) {
        return; // No hay timestamp de respuesta del bot aún
      }
      
      // Verificar si la conversación está en una etapa que requiere seguimiento
      // No enviar seguimiento si ya está completa, pausada, o abandonada
      if (state.status === 'complete' || state.status === 'paused' || state.status === 'abandoned') {
        return;
      }
      
      // Verificar si pasaron 24 horas desde la última respuesta del bot
      const now = Date.now();
      const lastResponse = new Date(state.lastBotResponseTime).getTime();
      const hoursSinceResponse = (now - lastResponse) / (1000 * 60 * 60);
      
      if (hoursSinceResponse >= 24) {
        // Verificar que el cliente no haya enviado mensajes recientemente
        // Solo enviar seguimiento si el último mensaje fue del bot (no del cliente)
        const lastMessage = state.messages[state.messages.length - 1];
        if (lastMessage && lastMessage.isBot) {
          logger.info(`📅 Han pasado ${hoursSinceResponse.toFixed(1)} horas desde la última respuesta del bot para ${number}. Generando mensaje de seguimiento contextualizado.`);
          
          // Generar mensaje de seguimiento contextualizado usando OpenAI
          const followUpMessage = await this.openaiService.generateFollowUpMessage(state);
          
          logger.info(`📝 Mensaje de seguimiento generado: "${followUpMessage.substring(0, 80)}..."`);
          
          // Enviar mensaje de seguimiento
          await this.whatsappService.sendMessage(number, followUpMessage);
          eventLogger.messageSent(number, followUpMessage);
          
          // Actualizar timestamp de respuesta del bot
          const { getTimestamp } = require('../utils/helpers');
          state.lastBotResponseTime = getTimestamp();
          state.addMessage(followUpMessage, true);
          state.incrementBotMessageCount();
          this.conversationManager.saveConversations();
          
          logger.info(`✅ Mensaje de seguimiento contextualizado enviado a ${number}`);
        }
      }
    } catch (error) {
      logger.error(`Error al verificar seguimiento para ${number}:`, error);
    }
  }
}

module.exports = MessageProcessor;

