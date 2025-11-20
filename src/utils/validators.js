/**
 * Validaciones de datos
 */

/**
 * Valida que un número de teléfono tenga formato correcto
 */
function isValidPhoneNumber(number) {
  if (!number || typeof number !== 'string') {
    return false;
  }
  
  // Formato básico: +5492234567890 o similar
  const phoneRegex = /^\+?[1-9]\d{10,14}$/;
  return phoneRegex.test(number.replace(/[\s-]/g, ''));
}

/**
 * Normaliza un número de teléfono
 */
function normalizePhoneNumber(number) {
  if (!number) return null;
  
  // Remover caracteres especiales excepto +
  let normalized = number.replace(/[\s-()]/g, '');
  
  // Si no empieza con +, agregarlo
  if (!normalized.startsWith('+')) {
    normalized = '+' + normalized;
  }
  
  return normalized;
}

/**
 * Valida que una medida tenga formato válido
 */
function isValidSize(size) {
  if (!size || typeof size !== 'string') {
    return false;
  }
  
  // Formato: 5x3cm, 4x4, etc.
  const sizeRegex = /^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(cm)?$/i;
  return sizeRegex.test(size.trim());
}

/**
 * Extrae medida de un texto
 */
function extractSize(text) {
  if (!text) return null;
  
  const sizeRegex = /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(cm)?/i;
  const match = text.match(sizeRegex);
  
  if (match) {
    return `${match[1]}x${match[2]}cm`;
  }
  
  return null;
}

/**
 * Detecta material mencionado en el texto
 */
function detectMaterial(text) {
  if (!text) return null;
  
  const lowerText = text.toLowerCase();
  
  const materials = {
    madera: ['madera', 'carpintería', 'carpinteria', 'carpintero', 'leño', 'maderero', 'carpintería', 'maderas', 'taller de carpintería'],
    cuero: ['cuero', 'cueros', 'marroquinería', 'marroquineria', 'marroquinero', 'cartera', 'carteras', 'marroquineria'],
    lacre: ['lacre', 'sellos de lacre', 'ceras'],
    alimentos: ['alimento', 'comida', 'galleta', 'masa', 'pan', 'repostería', 'reposteria', 'repostero', 'repostería'],
    hielo: ['hielo', 'cubos de hielo', 'cocktail']
  };
  
  for (const [material, keywords] of Object.entries(materials)) {
    if (keywords.some(keyword => lowerText.includes(keyword))) {
      return material;
    }
  }
  
  return null;
}

/**
 * Detecta tipo de uso (comercial, regalo, personal)
 */
function detectUseCase(text) {
  if (!text) return null;
  
  const lowerText = text.toLowerCase();
  
  if (lowerText.includes('emprendimiento') || 
      lowerText.includes('negocio') || 
      lowerText.includes('comercial') ||
      lowerText.includes('taller') ||
      lowerText.includes('producción')) {
    return 'commercial';
  }
  
  if (lowerText.includes('regalo') || 
      lowerText.includes('regalar') ||
      lowerText.includes('cumpleaños') ||
      lowerText.includes('navidad')) {
    return 'gift';
  }
  
  return 'personal';
}

module.exports = {
  isValidPhoneNumber,
  normalizePhoneNumber,
  isValidSize,
  extractSize,
  detectMaterial,
  detectUseCase
};

