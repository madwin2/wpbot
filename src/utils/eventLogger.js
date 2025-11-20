/**
 * Sistema de eventos para logs en tiempo real
 * Emite eventos que pueden ser capturados por el servidor web
 */

const { EventEmitter } = require('events');

class EventLogger extends EventEmitter {
  constructor() {
    super();
    this.logHistory = [];
    this.maxHistorySize = 1000; // Mantener últimos 1000 eventos
  }

  /**
   * Emite un evento de log
   */
  emitLog(type, data) {
    const logEntry = {
      id: Date.now() + Math.random(),
      timestamp: new Date().toISOString(),
      type,
      ...data
    };

    // Agregar al historial
    this.logHistory.push(logEntry);
    
    // Limitar tamaño del historial
    if (this.logHistory.length > this.maxHistorySize) {
      this.logHistory.shift();
    }

    // Emitir evento
    this.emit('log', logEntry);
  }

  /**
   * Mensaje recibido
   */
  messageReceived(number, text, hasMedia = false) {
    this.emitLog('message_received', {
      number: this.maskNumber(number),
      text: text.substring(0, 100), // Limitar longitud
      hasMedia,
      fullText: text
    });
  }

  /**
   * Bot activado (trigger detectado)
   */
  botActivated(number, trigger) {
    this.emitLog('bot_activated', {
      number: this.maskNumber(number),
      trigger
    });
  }

  /**
   * Respuesta enviada
   */
  messageSent(number, text) {
    this.emitLog('message_sent', {
      number: this.maskNumber(number),
      text: text.substring(0, 100)
    });
  }

  /**
   * Diseño recibido
   */
  designReceived(number) {
    this.emitLog('design_received', {
      number: this.maskNumber(number)
    });
  }

  /**
   * Audio recibido y transcrito
   */
  audioReceived(number, transcription) {
    this.emitLog('audio_received', {
      number: this.maskNumber(number),
      transcription: transcription.substring(0, 100)
    });
  }

  /**
   * Handoff completado
   */
  handoffCompleted(number, summary) {
    this.emitLog('handoff_completed', {
      number: this.maskNumber(number),
      summary: summary.substring(0, 200)
    });
  }

  /**
   * Etiqueta agregada a un chat
   */
  labelAdded(number, labelName, success = true, error = null) {
    this.emitLog('label_added', {
      number: this.maskNumber(number),
      label: labelName,
      success,
      error: error ? error.substring(0, 100) : null,
      text: success 
        ? `Etiqueta "${labelName}" agregada correctamente`
        : `Error al agregar etiqueta "${labelName}": ${error || 'Método no disponible'}`
    });
  }

  /**
   * Etiqueta removida de un chat
   */
  labelRemoved(number, labelName, success = true) {
    this.emitLog('label_removed', {
      number: this.maskNumber(number),
      label: labelName,
      success,
      text: success 
        ? `Etiqueta "${labelName}" removida correctamente`
        : `Error al remover etiqueta "${labelName}"`
    });
  }

  /**
   * Error
   */
  errorOccurred(error, context = {}) {
    this.emitLog('error', {
      message: error.message || String(error),
      context: JSON.stringify(context).substring(0, 200)
    });
  }

  /**
   * Estado de WhatsApp cambiado
   */
  whatsappStatusChanged(status, details = {}) {
    this.emitLog('whatsapp_status', {
      status,
      details: JSON.stringify(details).substring(0, 200)
    });
  }

  /**
   * Conversación iniciada
   */
  conversationStarted(number, phase) {
    this.emitLog('conversation_started', {
      number: this.maskNumber(number),
      phase
    });
  }

  /**
   * Conversación actualizada
   */
  conversationUpdated(number, updates) {
    this.emitLog('conversation_updated', {
      number: this.maskNumber(number),
      updates: JSON.stringify(updates).substring(0, 200)
    });
  }

  /**
   * Tokens usados en OpenAI
   */
  openaiTokensUsed(data) {
    const { promptTokens = 0, completionTokens = 0, totalTokens = 0, model = 'unknown' } = data;
    this.emitLog('openai_tokens', {
      promptTokens,
      completionTokens,
      totalTokens,
      model,
      text: `Tokens usados: ${totalTokens} (prompt: ${promptTokens}, completion: ${completionTokens}) - Modelo: ${model}`
    });
  }

  /**
   * Log genérico (para mensajes ignorados, etc.)
   */
  log(type, message, data = {}) {
    this.emitLog(type, {
      message: message,
      ...data
    });
  }

  /**
   * Enmascarar número de teléfono para privacidad
   */
  maskNumber(number) {
    if (!number) return 'unknown';
    const cleaned = number.replace(/[^0-9]/g, '');
    if (cleaned.length <= 4) return '***';
    return cleaned.substring(0, cleaned.length - 4) + '****';
  }

  /**
   * Obtener historial de logs
   */
  getHistory(limit = 100) {
    return this.logHistory.slice(-limit);
  }

  /**
   * Limpiar historial
   */
  clearHistory() {
    this.logHistory = [];
  }
}

// Singleton
const eventLogger = new EventLogger();

module.exports = eventLogger;

