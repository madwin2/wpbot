/**
 * Modelo de mensaje
 */

const { getTimestamp } = require('../utils/helpers');

class Message {
  constructor(data) {
    this.id = data.id || null;
    this.from = data.from; // Número de teléfono
    this.to = data.to || null;
    this.text = data.text || '';
    this.type = data.type || 'text'; // text, image, audio, video, etc
    this.isBot = data.isBot || false;
    this.timestamp = data.timestamp || getTimestamp();
    this.media = data.media || null; // Path o buffer de media
    this.processed = data.processed || false;
  }

  /**
   * Verifica si el mensaje tiene media
   */
  hasMedia() {
    return !!this.media && this.type !== 'text';
  }

  /**
   * Convierte a objeto plano
   */
  toJSON() {
    return {
      id: this.id,
      from: this.from,
      to: this.to,
      text: this.text,
      type: this.type,
      isBot: this.isBot,
      timestamp: this.timestamp,
      processed: this.processed
      // No incluir media en JSON para evitar problemas
    };
  }
}

module.exports = Message;








