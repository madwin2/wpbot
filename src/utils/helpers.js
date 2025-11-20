/**
 * Funciones auxiliares
 */

/**
 * Espera un tiempo aleatorio entre min y max (ms)
 */
function randomDelay(min, max) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, delay));
}

/**
 * Espera un tiempo fijo
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Formatea un número de teléfono para mostrar
 */
function formatPhoneNumber(number) {
  if (!number) return '';
  
  // +5492234567890 -> +54 9 223 456-7890
  const cleaned = number.replace(/[^\d+]/g, '');
  
  if (cleaned.startsWith('+549')) {
    const match = cleaned.match(/^\+549(\d{2})(\d{3})(\d{3})(\d{4})$/);
    if (match) {
      return `+54 9 ${match[1]} ${match[2]}-${match[3]}${match[4]}`;
    }
  }
  
  return number;
}

/**
 * Obtiene timestamp actual en formato ISO
 */
function getTimestamp() {
  return new Date().toISOString();
}

/**
 * Sanitiza texto para logging (remueve datos sensibles)
 */
function sanitizeForLog(text) {
  if (!text) return '';
  
  // Remover números de teléfono completos
  let sanitized = text.replace(/\+\d{10,}/g, '[PHONE]');
  
  // Remover emails
  sanitized = sanitized.replace(/[\w.-]+@[\w.-]+\.\w+/g, '[EMAIL]');
  
  return sanitized;
}

/**
 * Verifica si un texto contiene palabras clave
 */
function containsKeywords(text, keywords) {
  if (!text || !keywords || !Array.isArray(keywords)) {
    return false;
  }
  
  const lowerText = text.toLowerCase().trim();
  
  const result = keywords.some(keyword => {
    const lowerKeyword = keyword.toLowerCase().trim();
    const found = lowerText.includes(lowerKeyword);
    if (found) {
      console.log(`✅ Keyword encontrado: "${keyword}" en texto: "${text}"`);
    }
    return found;
  });
  
  if (!result) {
    console.log(`❌ Ningún keyword encontrado. Texto: "${text}", Keywords: [${keywords.join(', ')}]`);
  }
  
  return result;
}

module.exports = {
  randomDelay,
  sleep,
  formatPhoneNumber,
  getTimestamp,
  sanitizeForLog,
  containsKeywords
};

