/**
 * Configuración de OpenAI API
 */

require('dotenv').config();

module.exports = {
  apiKey: process.env.OPENAI_API_KEY,
  model: 'gpt-5-mini', // GPT-5-mini (más rápido y económico)
  maxTokens: 4000, // Aumentado significativamente porque GPT-5-mini usa reasoning_tokens que consumen tokens de completion
  temperature: 1, // GPT-5-mini solo soporta temperature: 1 (default)
  
  // Retry configuration
  maxRetries: 3,
  retryDelay: 5000, // 5 segundos
  
  // Rate limiting
  requestsPerMinute: 20
};






