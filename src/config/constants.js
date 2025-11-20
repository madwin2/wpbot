/**
 * Constantes globales del sistema
 */

module.exports = {
  // Estados de conversación
  CONVERSATION_STATUS: {
    ACTIVE: 'active',
    COMPLETE: 'complete',
    ABANDONED: 'abandoned',
    PAUSED: 'paused'
  },

  // Fases del embudo
  PHASES: {
    INITIAL: 'initial',
    EDUCATION: 'education',
    COLLECTION: 'collection',
    COMPLETE: 'complete'
  },

  // Tipos de uso
  USE_CASES: {
    COMMERCIAL: 'commercial',
    GIFT: 'gift',
    PERSONAL: 'personal'
  },

  // Tipos de diseño
  DESIGN_TYPES: {
    IMAGE: 'image',
    DESCRIPTION: 'description',
    CONFIRMED: 'confirmed'
  },

  // Materiales soportados
  MATERIALS: {
    MADERA: 'madera',
    CUERO: 'cuero',
    LACRE: 'lacre',
    ALIMENTOS: 'alimentos',
    HIELO: 'hielo'
  },

  // Palabra clave para handoff
  HANDOFF_KEYWORD: 'HANDOFF_VENDEDOR',

  // Etiquetas de WhatsApp
  CHAT_LABELS: {
    BOT: 'BOT',
    HACER_MUESTRA: 'Hacer Muestra',
    SEGUIR_CONVERSACION: 'Seguir Conversacion',
    FIN: 'Fin'
  }
};



