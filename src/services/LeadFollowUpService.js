/**
 * Servicio de seguimiento de leads
 * Envía mensajes automáticos de seguimiento si el cliente no responde
 */

const logger = require('../utils/logger');
const { getTimestamp } = require('../utils/helpers');

class LeadFollowUpService {
  constructor(whatsappService, conversationManager) {
    this.whatsappService = whatsappService;
    this.conversationManager = conversationManager;
    
    // Hora del día para verificación (10 AM)
    this.checkHour = 10;
    this.checkMinute = 0;
    
    // Tiempos de seguimiento (24 horas = 24 * 60 * 60 * 1000 ms)
    this.followUpDelay = 24 * 60 * 60 * 1000; // 24 horas
    
    // Mensajes de seguimiento
    this.followUpMessages = [
      {
        step: 1,
        text: '¿Pudiste ver la info? ¿Alguna duda sobre los sellos?'
      },
      {
        step: 2,
        text: '¿Seguís interesado? Te armo presupuesto sin compromiso'
      },
      {
        step: 3,
        text: '¿Seguís interesado? Te tengo una propuesta:\n\nSi confirmás esta semana, te incluimos un sello chico de 2x2cm.\n\n¿Te armo las muestras?'
      }
    ];
    
    // Iniciar verificación periódica
    this.startPeriodicCheck();
  }

  /**
   * Inicia la verificación periódica de leads que necesitan seguimiento
   * Se ejecuta todos los días a las 10 AM
   */
  startPeriodicCheck() {
    logger.info(`🔄 Iniciando servicio de seguimiento de leads (se ejecutará diariamente a las ${this.checkHour}:${this.checkMinute.toString().padStart(2, '0')})`);
    
    // Calcular tiempo hasta la próxima ejecución
    this.scheduleNextCheck();
  }
  
  /**
   * Programa la próxima verificación para las 10 AM del día siguiente
   */
  scheduleNextCheck() {
    const now = new Date();
    const scheduledTime = new Date();
    scheduledTime.setHours(this.checkHour, this.checkMinute, 0, 0);
    
    // Si ya pasó la hora de hoy, programar para mañana
    if (now >= scheduledTime) {
      scheduledTime.setDate(scheduledTime.getDate() + 1);
    }
    
    const timeUntilCheck = scheduledTime.getTime() - now.getTime();
    const hours = Math.floor(timeUntilCheck / (1000 * 60 * 60));
    const minutes = Math.floor((timeUntilCheck % (1000 * 60 * 60)) / (1000 * 60));
    
    logger.info(`⏰ Próxima verificación de seguimientos programada para ${scheduledTime.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })} (en ${hours}h ${minutes}m)`);
    
    setTimeout(() => {
      logger.info('🔔 Ejecutando verificación diaria de seguimientos...');
      this.checkAndSendFollowUps()
        .then(() => {
          logger.info('✅ Verificación diaria completada');
          // Programar la próxima verificación para mañana
          this.scheduleNextCheck();
        })
        .catch(error => {
          logger.error('❌ Error en verificación diaria:', error);
          // Programar la próxima verificación para mañana de todas formas
          this.scheduleNextCheck();
        });
    }, timeUntilCheck);
  }

  /**
   * Verifica y envía mensajes de seguimiento a leads que no han respondido
   */
  async checkAndSendFollowUps() {
    try {
      logger.info('🔍 Verificando leads que necesitan seguimiento...');
      const conversations = this.conversationManager.getAllConversations();
      const now = Date.now();
      
      logger.info(`📊 Total de conversaciones: ${conversations.size}`);
      let processed = 0;
      let skipped = 0;
      
      for (const [number, state] of conversations) {
        // Procesar conversaciones activas o abandonadas (no las complete ni pausadas)
        // Complete = ya hubo handoff al vendedor, no molestamos más al cliente
        // Pausada = el vendedor pausó manualmente
        if (state.status === 'complete' || state.status === 'paused') {
          skipped++;
          continue;
        }
        
        processed++;
        
        // Verificar si el bot ya envió algún mensaje
        if (state.botMessageCount === 0) {
          continue; // Aún no se envió el primer mensaje
        }
        
        // Obtener timestamp del último mensaje del bot
        const lastBotMessageTime = this.getLastBotMessageTime(state);
        if (!lastBotMessageTime) {
          continue; // No hay timestamp del último mensaje
        }
        
        // Calcular tiempo transcurrido desde el último mensaje del bot
        const timeSinceLastMessage = now - lastBotMessageTime;
        
        // Verificar qué paso de seguimiento corresponde
        const followUpStep = this.getFollowUpStep(state, timeSinceLastMessage);
        
        if (followUpStep > 0) {
          // Verificar si ya se envió este paso de seguimiento
          const lastFollowUpStep = state.lastFollowUpStep || 0;
          
          if (followUpStep > lastFollowUpStep) {
            // Enviar mensaje de seguimiento
            await this.sendFollowUp(number, state, followUpStep);
          }
        }
      }
      
      logger.info(`✅ Verificación completada. Procesados: ${processed}, Omitidos (complete/paused): ${skipped}`);
    } catch (error) {
      logger.error('❌ Error al verificar seguimiento de leads:', error);
    }
  }

  /**
   * Obtiene el timestamp del último mensaje del bot
   */
  getLastBotMessageTime(state) {
    // Buscar el último mensaje del bot en el historial
    for (let i = state.messages.length - 1; i >= 0; i--) {
      if (state.messages[i].isBot) {
        const timestamp = state.messages[i].timestamp;
        if (timestamp) {
          // Convertir timestamp string a número si es necesario
          return typeof timestamp === 'string' 
            ? new Date(timestamp).getTime()
            : timestamp;
        }
      }
    }
    
    // Si no hay mensajes del bot en el historial, usar lastGreetingSent como fallback
    if (state.lastGreetingSent) {
      // Convertir timestamp string a número si es necesario
      const timestamp = typeof state.lastGreetingSent === 'string' 
        ? new Date(state.lastGreetingSent).getTime()
        : state.lastGreetingSent;
      return timestamp;
    }
    
    return null;
  }

  /**
   * Determina qué paso de seguimiento corresponde según el tiempo transcurrido
   */
  getFollowUpStep(state, timeSinceLastMessage) {
    // Si el cliente respondió después del último mensaje del bot, no enviar seguimiento
    const lastUserMessageTime = this.getLastUserMessageTime(state);
    if (lastUserMessageTime) {
      const lastBotMessageTime = this.getLastBotMessageTime(state);
      if (lastBotMessageTime && lastUserMessageTime > lastBotMessageTime) {
        // El cliente respondió después del último mensaje del bot
        return 0; // No enviar seguimiento
      }
    }
    
    const lastFollowUpStep = state.lastFollowUpStep || 0;
    const lastFollowUpSent = state.lastFollowUpSent;
    
    // Si nunca se envió seguimiento, verificar si pasaron 24h desde el último mensaje del bot
    if (lastFollowUpStep === 0) {
      if (timeSinceLastMessage >= this.followUpDelay) {
        return 1; // Enviar paso 1
      }
      return 0;
    }
    
    // Si ya se envió algún seguimiento, calcular desde ese momento
    if (lastFollowUpSent) {
      const lastFollowUpTime = typeof lastFollowUpSent === 'string' 
        ? new Date(lastFollowUpSent).getTime()
        : lastFollowUpSent;
      const timeSinceLastFollowUp = Date.now() - lastFollowUpTime;
      
      // Verificar si el cliente respondió después del último seguimiento
      if (lastUserMessageTime && lastUserMessageTime > lastFollowUpTime) {
        return 0; // Cliente respondió, no enviar más seguimiento
      }
      
      // Si pasaron 24h desde el último seguimiento, enviar el siguiente paso
      if (timeSinceLastFollowUp >= this.followUpDelay) {
        const nextStep = lastFollowUpStep + 1;
        return nextStep <= 3 ? nextStep : 0; // Máximo 3 pasos
      }
    }
    
    return 0; // Aún no es tiempo de seguimiento
  }

  /**
   * Obtiene el timestamp del último mensaje del usuario
   */
  getLastUserMessageTime(state) {
    // Buscar el último mensaje del usuario en el historial
    for (let i = state.messages.length - 1; i >= 0; i--) {
      if (!state.messages[i].isBot) {
        const timestamp = state.messages[i].timestamp;
        if (timestamp) {
          // Convertir timestamp string a número si es necesario
          return typeof timestamp === 'string' 
            ? new Date(timestamp).getTime()
            : timestamp;
        }
      }
    }
    return null;
  }

  /**
   * Envía un mensaje de seguimiento
   */
  async sendFollowUp(number, state, step) {
    try {
      const followUpMessage = this.followUpMessages.find(m => m.step === step);
      if (!followUpMessage) {
        logger.error(`No se encontró mensaje de seguimiento para paso ${step}`);
        return;
      }
      
      logger.info(`📤 Enviando mensaje de seguimiento paso ${step} a ${number}`);
      
      // Enviar mensaje
      await this.whatsappService.sendMessage(number, followUpMessage.text);
      
      // Actualizar estado
      state.lastFollowUpStep = step;
      state.lastFollowUpSent = getTimestamp();
      
      logger.debug(`[FollowUp] Estado actualizado para ${number}: lastFollowUpStep=${state.lastFollowUpStep}, lastFollowUpSent=${state.lastFollowUpSent}`);
      
      // Agregar mensaje al historial
      state.addMessage(followUpMessage.text, true);
      
      // Guardar conversación
      logger.debug(`[FollowUp] Guardando conversaciones después de enviar seguimiento a ${number}...`);
      this.conversationManager.saveConversations();
      logger.debug(`[FollowUp] Conversaciones guardadas para ${number}`);
      
      logger.info(`✅ Mensaje de seguimiento paso ${step} enviado a ${number}`);
    } catch (error) {
      logger.error(`Error al enviar mensaje de seguimiento a ${number}:`, error);
    }
  }

  /**
   * Marca que el cliente respondió (llamado cuando se recibe un mensaje del cliente)
   */
  markClientResponded(number) {
    const state = this.conversationManager.getConversation(number);
    if (state) {
      // Resetear seguimiento si el cliente responde
      // Esto evita enviar más mensajes de seguimiento
      state.clientLastResponseTime = Date.now();
      this.conversationManager.saveConversations();
    }
  }
}

module.exports = LeadFollowUpService;

