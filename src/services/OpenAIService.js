/**
 * Servicio de OpenAI API
 * Genera respuestas inteligentes usando GPT-5-mini
 */

const OpenAI = require('openai');
const logger = require('../utils/logger');
const openaiConfig = require('../config/openai.config');
const { buildSystemPrompt, buildConversationHistory } = require('../config/prompt');
const { HANDOFF_KEYWORD } = require('../config/constants');
const { sleep } = require('../utils/helpers');

class OpenAIService {
  constructor(knowledgeService = null) {
    this.client = new OpenAI({
      apiKey: openaiConfig.apiKey
    });

    this.knowledgeService = knowledgeService;

    if (!openaiConfig.apiKey) {
      logger.error('OPENAI_API_KEY no está configurada');
      throw new Error('OPENAI_API_KEY requerida');
    }
  }

  /**
   * Genera respuesta usando OpenAI API
   */
  async generateResponse(conversationState, groupedMessages) {
    try {
      // Buscar conocimiento relevante si hay KnowledgeService
      let knowledgeContent = '';
      if (this.knowledgeService) {
        try {
          const userMessage = groupedMessages
            .filter(msg => !msg.isBot && msg.text)
            .map(msg => msg.text)
            .join(' ');
          
          if (userMessage) {
            const knowledgeResults = await this.knowledgeService.searchKnowledge(userMessage);
            if (knowledgeResults && knowledgeResults.length > 0) {
              knowledgeContent = knowledgeResults
                .map(k => `[${k.category}] ${k.content}`)
                .join('\n\n');
              logger.info(`📚 Conocimiento relevante encontrado: ${knowledgeResults.length} resultado(s) para mensaje: "${userMessage.substring(0, 50)}"`);
              knowledgeResults.forEach((k, idx) => {
                logger.info(`   ${idx + 1}. ${k.id} (${k.category}) - Score: ${k.matchScore.toFixed(1)} - Alias: ${k.matchedAlias || 'N/A'}`);
              });
            } else {
              logger.debug(`🔍 No se encontró conocimiento relevante para: "${userMessage.substring(0, 50)}"`);
            }
          }
        } catch (error) {
          logger.warn('Error al buscar conocimiento, continuando sin RAG:', error.message);
        }
      }

      const systemPrompt = buildSystemPrompt(conversationState, knowledgeContent);
      
      // Construir mensajes para la API (OpenAI usa system como primer mensaje)
      const messages = this.buildMessages(conversationState, groupedMessages, systemPrompt);
      
      // Agregar imágenes si hay en los mensajes agrupados
      this.addImagesToMessages(messages, groupedMessages);

      // Llamar a OpenAI API
      let response;
      let retries = 0;
      
      // Log del request para debugging
      logger.debug(`📤 Enviando request a OpenAI:`, {
        model: openaiConfig.model,
        messagesCount: messages.length,
        systemPromptLength: messages[0]?.content?.length || 0,
        lastUserMessage: this.getContentPreview(messages[messages.length - 1]?.content)
      });
      
      while (retries < openaiConfig.maxRetries) {
        try {
          // GPT-5-mini usa max_completion_tokens en lugar de max_tokens
          // GPT-5-mini solo soporta temperature: 1 (default)
          const requestParams = {
            model: openaiConfig.model,
            max_completion_tokens: openaiConfig.maxTokens,
            temperature: 1, // GPT-5-mini solo acepta temperature: 1
            messages: messages
          };
          
          response = await this.client.chat.completions.create(requestParams);
          
          // Log de la respuesta para debugging
          logger.debug(`📥 Respuesta recibida de OpenAI:`, {
            hasChoices: !!response.choices,
            choicesLength: response.choices?.length || 0,
            hasContent: !!response.choices?.[0]?.message?.content,
            contentLength: response.choices?.[0]?.message?.content?.length || 0,
            contentPreview: response.choices?.[0]?.message?.content?.substring(0, 100) || 'N/A',
            usage: response.usage || {}
          });

          break; // Éxito, salir del loop
        } catch (error) {
          retries++;
          
          if (error.status === 429) {
            // Rate limit - esperar más tiempo
            const waitTime = openaiConfig.retryDelay * retries;
            logger.warn(`Rate limit alcanzado. Esperando ${waitTime}ms...`);
            await sleep(waitTime);
            continue;
          }
          
          if (retries >= openaiConfig.maxRetries) {
            throw error;
          }
          
          logger.warn(`Error en OpenAI API (intento ${retries}/${openaiConfig.maxRetries}):`, error.message);
          await sleep(openaiConfig.retryDelay);
        }
      }

      // Extraer texto de la respuesta
      const responseText = response.choices[0]?.message?.content;
      
      // Validar que la respuesta no esté vacía
      if (!responseText || typeof responseText !== 'string') {
        logger.error('OpenAI devolvió una respuesta vacía o inválida:', { response });
        throw new Error('OpenAI devolvió una respuesta vacía o inválida');
      }
      
      // Obtener información de tokens usados
      const usage = response.usage || {};
      const promptTokens = usage.prompt_tokens || 0;
      const completionTokens = usage.completion_tokens || 0;
      const totalTokens = usage.total_tokens || 0;
      
      // Registrar tokens usados en los logs
      const eventLogger = require('../utils/eventLogger');
      eventLogger.openaiTokensUsed({
        promptTokens,
        completionTokens,
        totalTokens,
        model: openaiConfig.model
      });
      
      // Detectar handoff
      const hasHandoff = this.detectHandoff(responseText);
      
      logger.info(`Respuesta generada por OpenAI (handoff: ${hasHandoff}) - Tokens: ${totalTokens} (prompt: ${promptTokens}, completion: ${completionTokens})`);
      
      // Limpiar respuesta (remover keyword si existe)
      const cleanResponse = responseText.replace(HANDOFF_KEYWORD, '').trim();
      
      // Validar que la respuesta limpia no esté vacía
      if (!cleanResponse || cleanResponse.length === 0) {
        logger.error('OpenAI devolvió una respuesta vacía después de limpiar:', { originalText: responseText });
        throw new Error('OpenAI devolvió una respuesta vacía después de limpiar');
      }
      
      return {
        text: cleanResponse,
        hasHandoff
      };
    } catch (error) {
      logger.error('Error al generar respuesta con OpenAI:', error);
      
      // Emitir evento de error
      const eventLogger = require('../utils/eventLogger');
      eventLogger.errorOccurred(error, { service: 'OpenAI', method: 'generateResponse' });
      throw error;
    }
  }

  /**
   * Construye el array de mensajes para la API
   * OpenAI usa system como primer mensaje
   */
  buildMessages(conversationState, groupedMessages, systemPrompt) {
    const messages = [];

    // Agregar system prompt como primer mensaje
    messages.push({
      role: 'system',
      content: systemPrompt
    });

    // Si hay trigger (con o sin mensajes adicionales) y es la primera respuesta del bot,
    // NO incluir el historial previo porque queremos que OpenAI procese TODOS los mensajes juntos
    // como si fuera la primera interacción
    const hasTriggerWithAdditionalMessages = conversationState._hasTriggerWithAdditionalMessages === true;
    const additionalMessagesCount = conversationState._additionalMessagesCount || 0;
    const isFirstBotMessage = conversationState.botMessageCount === 0;
    
    // Si es la primera respuesta del bot, siempre enviar todos los mensajes sin historial previo
    // Esto asegura que el trigger (solo o con mensajes adicionales) se procese correctamente
    if (isFirstBotMessage) {
      // Cuando hay trigger (solo o con mensajes adicionales) y es la primera respuesta,
      // enviar TODOS los mensajes agrupados juntos sin historial previo
      logger.info(`🔄 Primera respuesta con trigger detectado. Enviando TODOS los mensajes agrupados sin historial previo.`);
      
      const allMessagesText = groupedMessages
        .filter(msg => msg.text && msg.text.trim())
        .map(msg => msg.text)
        .join('\n');
      
      if (allMessagesText) {
        messages.push({
          role: 'user',
          content: allMessagesText
        });
      }
      
      logger.info(`📤 Mensajes enviados a OpenAI (primera respuesta con trigger): "${allMessagesText.substring(0, 100)}..."`);
    } else {
      // Comportamiento normal: incluir historial y filtrar duplicados
    // Agregar historial previo (últimos 10 mensajes)
    const recentMessages = conversationState.messages.slice(-10);
    
    for (const msg of recentMessages) {
      messages.push({
        role: msg.isBot ? 'assistant' : 'user',
        content: msg.text
      });
    }

      // Filtrar mensajes agrupados para evitar duplicados que ya están en el historial
      // Comparar con los mensajes recientes para evitar agregar el mismo mensaje dos veces
      const recentTexts = new Set(recentMessages.map(msg => this.normalizeText(msg.text || '')));
      
      const newGroupedMessages = groupedMessages.filter(msg => {
        if (!msg.text || !msg.text.trim()) return false;
        const normalizedText = this.normalizeText(msg.text);
        // Solo incluir si NO está ya en el historial reciente
        return !recentTexts.has(normalizedText);
      });

      // Agregar solo los mensajes nuevos que no están en el historial
      const currentText = newGroupedMessages
      .map(msg => msg.text)
      .filter(text => text && text.trim())
      .join('\n');

    if (currentText) {
      messages.push({
        role: 'user',
        content: currentText
      });
      }
    }

    return messages;
  }

  /**
   * Adapta respuesta.md con los mensajes adicionales del cliente usando OpenAI
   */
  async adaptResponseTemplate(responseTemplate, groupedMessages, conversationState) {
    try {
      // Filtrar SOLO los mensajes adicionales (excluir el trigger que es el primer mensaje)
      const additionalMessages = groupedMessages
        .filter((msg, index) => index > 0 && !msg.isBot && msg.text) // Excluir el primer mensaje (trigger)
        .map(msg => msg.text)
        .join('\n');
      
      if (!additionalMessages || additionalMessages.trim().length === 0) {
        // Si no hay mensajes adicionales, retornar respuesta.md sin modificar
        return {
          text: responseTemplate,
          hasHandoff: false
        };
      }
      
      // Buscar conocimiento relevante si hay KnowledgeService
      let knowledgeContent = '';
      if (this.knowledgeService) {
        try {
          if (additionalMessages) {
            const knowledgeResults = await this.knowledgeService.searchKnowledge(additionalMessages);
            if (knowledgeResults && knowledgeResults.length > 0) {
              knowledgeContent = knowledgeResults
                .map(k => `[${k.category}] ${k.content}`)
                .join('\n\n');
              logger.info(`📚 Conocimiento relevante encontrado para adaptar respuesta: ${knowledgeResults.length} resultado(s)`);
            }
          }
        } catch (error) {
          logger.error('Error al buscar conocimiento para adaptar respuesta:', error);
        }
      }
      
      let knowledgeSection = '';
      if (knowledgeContent) {
        knowledgeSection = `\n\nINFORMACIÓN DE LA BASE DE CONOCIMIENTO (USA ESTA INFO SI ES RELEVANTE):
${knowledgeContent}

IMPORTANTE: Si la información está en la base de conocimiento de arriba, ÚSALA. Si el cliente pregunta sobre envíos, usa los valores, días hábiles y empresas de la base de conocimiento.`;
      }
      
      const systemPrompt = `Sos Julian, asesor de ventas de Alcohn, una empresa de Mar del Plata que fabrica sellos de bronce personalizados mecanizados con CNC.

Tu objetivo es ADAPTAR la siguiente respuesta base para incluir la información adicional que el cliente pregunta, pero MANTENIENDO la estructura y contenido completo de la respuesta base.

RESPUESTA BASE (DEBES MANTENERLA COMPLETA):
${responseTemplate}${knowledgeSection}

INSTRUCCIONES CRÍTICAS:
1. DEBES mantener TODA la información de la respuesta base (precios, materiales, medidas, etc.)
2. DEBES mantener la estructura y formato de la respuesta base
3. SOLO debes EXTENDER o ADAPTAR las partes relevantes según la consulta del cliente
4. Si el cliente pregunta sobre envíos, extiende la línea "📦 Hacemos envíos a todo el país" con la información específica (usa la info de la base de conocimiento si está disponible)
5. Si el cliente pregunta sobre materiales que NO sirven (ej: acero), responde de forma BREVE y CONCISA (1-2 oraciones máximo). NO te extiendas explicando procesos técnicos.
6. Si el cliente pregunta sobre precios, mantén la sección de precios pero puedes mencionar que necesitas el diseño
7. Si el cliente menciona su nombre, úsalo en el saludo
8. Divide la respuesta por doble salto de línea (\n\n) - cada bloque será un mensaje separado
9. NO generes una respuesta completamente diferente - DEBES mantener la respuesta base y solo extender las partes necesarias
10. Sé natural y conversacional, NO robótico
11. 🚨🚨🚨 CRÍTICO: Respuestas MUY CONCISAS - máximo 1-2 oraciones por extensión. NO te extiendas con explicaciones técnicas largas.

El cliente hizo esta consulta adicional:
${additionalMessages}

Genera la respuesta adaptada MANTENIENDO la estructura completa de la respuesta base y solo extendiendo las partes relevantes de forma BREVE y CONCISA según la consulta del cliente.`;

      const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: additionalMessages }
      ];

      const requestParams = {
        model: openaiConfig.model,
        max_completion_tokens: openaiConfig.maxTokens,
        temperature: 1,
        messages: messages
      };

      logger.info(`🤖 Enviando request a OpenAI para adaptar respuesta.md para ${conversationState.number}`);
      const response = await this.client.chat.completions.create(requestParams);
      
      const choice = response.choices[0];
      const responseText = choice.message.content.trim();
      
      // Log de tokens usados
      const usage = response.usage || {};
      logger.info(`📊 Tokens usados para adaptar respuesta:`, {
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: usage.completion_tokens || 0,
        totalTokens: usage.total_tokens || 0,
        reasoningTokens: usage.reasoning_tokens || 0
      });
      
      // Emitir evento de tokens
      const eventLogger = require('../utils/eventLogger');
      eventLogger.openaiTokensUsed({
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: usage.completion_tokens || 0,
        totalTokens: usage.total_tokens || 0,
        model: openaiConfig.model
      });

      if (!responseText || responseText.length === 0) {
        logger.error('OpenAI devolvió respuesta vacía al adaptar respuesta.md');
        throw new Error('Respuesta vacía de OpenAI');
      }

      // Verificar si hay handoff
      const hasHandoff = responseText.includes(HANDOFF_KEYWORD);

      return {
        text: responseText,
        hasHandoff
      };
    } catch (error) {
      logger.error('Error al adaptar respuesta.md con OpenAI:', error);
      throw error;
    }
  }

  /**
   * Normaliza texto para comparación (remueve espacios extras y convierte a lowercase)
   */
  normalizeText(text) {
    if (!text) return '';
    return text.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /**
   * Agrega imágenes a los mensajes si hay
   */
  addImagesToMessages(messages, groupedMessages) {
    for (const msg of groupedMessages) {
      if (msg.type === 'image' && msg.media && msg.media.data) {
        // Buscar el último mensaje de usuario y agregar la imagen
        let lastUserMessage = null;
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i].role === 'user') {
            lastUserMessage = messages[i];
            break;
          }
        }

        if (lastUserMessage) {
          // Convertir a formato OpenAI (array de content)
          if (typeof lastUserMessage.content === 'string') {
            lastUserMessage.content = [
              {
                type: 'text',
                text: lastUserMessage.content
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/jpeg;base64,${msg.media.data}`
                }
              }
            ];
          } else if (Array.isArray(lastUserMessage.content)) {
            lastUserMessage.content.push({
              type: 'image_url',
              image_url: {
                url: `data:image/jpeg;base64,${msg.media.data}`
              }
            });
          }
        }
      }
    }
  }

  /**
   * Obtiene un preview seguro del contenido de un mensaje (maneja strings o arrays para vision)
   */
  getContentPreview(content, limit = 100) {
    if (!content) return 'N/A';

    if (typeof content === 'string') {
      return content.substring(0, limit);
    }

    if (Array.isArray(content)) {
      const textPart = content.find(part => part?.type === 'text' && typeof part?.text === 'string');
      if (textPart) {
        return textPart.text.substring(0, limit);
      }
      return JSON.stringify(content).substring(0, limit);
    }

    if (typeof content === 'object') {
      const textValue = typeof content.text === 'string'
        ? content.text
        : typeof content.content === 'string'
          ? content.content
          : null;

      if (textValue) {
        return textValue.substring(0, limit);
      }

      return JSON.stringify(content).substring(0, limit);
    }

    return String(content).substring(0, limit);
  }

  /**
   * Detecta si la respuesta contiene el keyword de handoff
   */
  detectHandoff(responseText) {
    if (!responseText) return false;
    return responseText.includes(HANDOFF_KEYWORD);
  }

  /**
   * Analiza imagen usando OpenAI Vision
   */
  async analyzeImage(imageBuffer, prompt = 'Analiza esta imagen. ¿Es un logo, diseño o marca comercial? Describe brevemente qué contiene.') {
    try {
      logger.info(`🤖 Llamando a OpenAI Vision API (modelo: ${openaiConfig.model})...`);
      logger.info(`📊 Tamaño de imagen: ${imageBuffer.length} bytes`);
      
      const response = await this.client.chat.completions.create({
        model: openaiConfig.model,
        max_completion_tokens: 500,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: prompt
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/jpeg;base64,${imageBuffer.toString('base64')}`
                }
              }
            ]
          }
        ]
      });

      logger.info(`✅ Respuesta recibida de OpenAI Vision`);

      if (response.choices && response.choices[0] && response.choices[0].message) {
        const content = response.choices[0].message.content;
        logger.info(`✅ Contenido del análisis: "${content?.substring(0, 150)}..."`);
        return content;
      }
      
      logger.error('❌ Respuesta de OpenAI Vision sin contenido válido:', {
        hasChoices: !!response.choices,
        choicesLength: response.choices?.length,
        firstChoice: response.choices?.[0]
      });
      return null;
    } catch (error) {
      logger.error('❌ Error crítico al analizar imagen con OpenAI Vision:', {
        error: error.message,
        code: error.code,
        type: error.type,
        status: error.status,
        stack: error.stack
      });
      return null;
    }
  }

  /**
   * Genera un mensaje de seguimiento contextualizado basado en la conversación
   * Se usa cuando pasaron 24 horas desde la última respuesta del bot
   */
  async generateFollowUpMessage(conversationState) {
    try {
      // Construir historial de conversación para contexto
      const conversationHistory = buildConversationHistory(conversationState.messages);
      
      // Información del estado actual
      const materialInfo = conversationState.material ? `Material mencionado: ${conversationState.material}` : 'Material no especificado aún';
      const designInfo = conversationState.hasDesign ? 'El cliente ya tiene diseño' : 'El cliente aún no tiene diseño';
      const sizeInfo = conversationState.hasSize ? `Medida: ${conversationState.sizeValue}` : 'Medida no especificada aún';
      
      const followUpPrompt = `Sos Julian, asesor de ventas de Alcohn, una empresa de Mar del Plata que fabrica sellos de bronce personalizados.

CONTEXTO DE LA CONVERSACIÓN:
- ${materialInfo}
- ${designInfo}
- ${sizeInfo}
- Fase actual: ${conversationState.phase}

HISTORIAL DE LA CONVERSACIÓN:
${conversationHistory}

INSTRUCCIONES:
Han pasado 24 horas desde tu última respuesta y el cliente no ha respondido. Necesitas enviar un mensaje de seguimiento amigable y contextualizado que:
1. Sea relevante a lo que se habló en la conversación
2. Mencione específicamente algo de lo que se conversó (material, diseño, medida, etc.)
3. Sea natural y no genérico
4. Invite al cliente a continuar la conversación
5. Sea conciso (máximo 2-3 oraciones)
6. Use lenguaje argentino natural (vos, dale, che)
7. Use máximo 1-2 emojis
8. NO uses comas ni puntos en medio de oraciones, solo ? y ! al final

Ejemplos de buenos mensajes de seguimiento:
- Si hablaron de madera: "Hola! Cómo va? Te acordás que habíamos hablado del sello para madera? Si tenés alguna duda o querés avanzar con el diseño, escribime 😊"
- Si hablaron de diseño pero falta medida: "Hola! Todo bien? Te acordás que tenías el diseño? Si querés avanzar con eso o tenés alguna duda, escribime cuando quieras 😊"
- Si no se especificó material: "Hola! Cómo estás? Te acordás que habíamos hablado de los sellos? Si tenés alguna duda o querés contarme para qué lo necesitás, escribime 😊"

Genera UN SOLO mensaje de seguimiento contextualizado basado en esta conversación específica:`;

      const response = await this.client.chat.completions.create({
        model: openaiConfig.model,
        max_completion_tokens: 150,
        temperature: 1, // GPT-5-mini solo acepta temperature: 1
        messages: [
          {
            role: 'system',
            content: 'Eres Julian, un asesor de ventas amigable y profesional. Generas mensajes de seguimiento contextualizados y naturales.'
          },
          {
            role: 'user',
            content: followUpPrompt
          }
        ]
      });

      const followUpMessage = response.choices[0].message.content.trim();
      
      logger.info(`Mensaje de seguimiento generado contextualizado para conversación`);
      
      return followUpMessage;
    } catch (error) {
      logger.error('Error al generar mensaje de seguimiento con OpenAI:', error);
      
      // Fallback a mensajes simples si falla OpenAI
      const fallbackMessages = [
        "Hola! Cómo va? Te escribo para ver si tenés alguna duda sobre los sellos 😊",
        "Hola! Todo bien? Si tenés alguna consulta sobre los sellos, escribime cuando quieras 😊",
        "Hola! Cómo estás? Si necesitás algo más sobre los sellos, acá estoy 😊"
      ];
      
      return fallbackMessages[Math.floor(Math.random() * fallbackMessages.length)];
    }
  }
}

module.exports = OpenAIService;

