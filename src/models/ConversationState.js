/**
 * Modelo de estado de conversación
 */

const { CONVERSATION_STATUS, PHASES, USE_CASES, DESIGN_TYPES } = require('../config/constants');
const { getTimestamp } = require('../utils/helpers');

class ConversationState {
  constructor(number) {
    this.number = number;
    this.status = CONVERSATION_STATUS.ACTIVE;
    this.phase = PHASES.INITIAL;
    
    // Datos recopilados
    this.material = null;
    this.useCase = null;
    this.hasDesign = false;
    this.designType = null;
    this.designDescription = null;
    this.hasSize = false;
    this.sizeValue = null;
    
    // Contexto adicional
    this.intensiveUse = false;
    this.complexDesign = false;
    
    // Metadata
    this.startTime = getTimestamp();
    this.lastMessageTime = getTimestamp();
    this.messages = [];
    
    // Media
    this.designImagePath = null;
    
    // Nuevos campos
    this.botMessageCount = 0; // Contador de mensajes del bot
    this.pausedAt = null; // Timestamp cuando se pausó
    this.pausedBy = null; // Quién pausó (vendor_command, etc.)
    this.label = null; // Etiqueta actual del chat (guardada internamente, no en WhatsApp)
    this.lastGreetingSent = null; // Timestamp del último saludo enviado por el bot
    this.lastBotResponseTime = null; // Timestamp de la última respuesta del bot (no incluye saludo inicial)
    this.lastUserMessageText = null; // Último mensaje del cliente
    this.lastUserMessageTime = null; // Timestamp del último mensaje del cliente
    this.lastFollowUpStep = 0; // Paso del seguimiento automático
    this.lastFollowUpSent = null; // Timestamp del último seguimiento enviado
  }

  /**
   * Actualiza el estado de la conversación
   */
  update(data) {
    Object.assign(this, data);
    this.lastMessageTime = getTimestamp();
  }

  /**
   * Agrega un mensaje al historial
   */
  addMessage(text, isBot = false, media = null) {
    const timestamp = getTimestamp();
    
    this.messages.push({
      text,
      isBot,
      media,
      timestamp
    });
    
    this.lastMessageTime = timestamp;
    
    if (isBot) {
      this.lastBotResponseTime = timestamp;
    } else {
      this.lastUserMessageText = text;
      this.lastUserMessageTime = timestamp;
    }
  }

  /**
   * Verifica si el objetivo está cumplido
   * Solo requiere diseño - la medida no es obligatoria
   */
  isObjectiveComplete() {
    return this.hasDesign; // Solo diseño es obligatorio
  }

  /**
   * Marca como completa
   */
  markComplete() {
    this.status = CONVERSATION_STATUS.COMPLETE;
    this.phase = PHASES.COMPLETE;
  }

  /**
   * Marca como abandonada
   */
  markAbandoned() {
    this.status = CONVERSATION_STATUS.ABANDONED;
  }

  /**
   * Marca como pausada
   */
  markPaused(by = 'system') {
    this.status = CONVERSATION_STATUS.PAUSED;
    this.pausedAt = getTimestamp();
    this.pausedBy = by;
  }

  /**
   * Incrementa el contador de mensajes del bot
   */
  incrementBotMessageCount() {
    this.botMessageCount++;
  }

  /**
   * Establece la etiqueta del chat (guardada internamente)
   */
  setLabel(labelName) {
    this.label = labelName;
  }

  /**
   * Remueve la etiqueta del chat
   */
  removeLabel() {
    this.label = null;
  }

  /**
   * Convierte a objeto plano para persistencia
   */
  toJSON() {
    return {
      number: this.number,
      status: this.status,
      phase: this.phase,
      material: this.material,
      useCase: this.useCase,
      hasDesign: this.hasDesign,
      designType: this.designType,
      designDescription: this.designDescription,
      hasSize: this.hasSize,
      sizeValue: this.sizeValue,
      intensiveUse: this.intensiveUse,
      complexDesign: this.complexDesign,
      startTime: this.startTime,
      lastMessageTime: this.lastMessageTime,
      messages: this.messages,
      designImagePath: this.designImagePath,
      botMessageCount: this.botMessageCount || 0,
      pausedAt: this.pausedAt || null,
      pausedBy: this.pausedBy || null,
      lastGreetingSent: this.lastGreetingSent || null,
      lastBotResponseTime: this.lastBotResponseTime || null,
      lastUserMessageText: this.lastUserMessageText || null,
      lastUserMessageTime: this.lastUserMessageTime || null,
      lastFollowUpStep: this.lastFollowUpStep || 0,
      lastFollowUpSent: this.lastFollowUpSent || null
    };
  }

  /**
   * Crea instancia desde objeto plano
   */
  static fromJSON(data) {
    const state = new ConversationState(data.number);
    Object.assign(state, data);
    state.botMessageCount = data.botMessageCount || 0;
    state.lastFollowUpStep = data.lastFollowUpStep || 0;
    return state;
  }
}

module.exports = ConversationState;

