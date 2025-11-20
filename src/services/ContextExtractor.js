/**
 * Servicio para extraer información estructurada del contexto usando LLM
 * Reemplaza la detección rígida por keywords con análisis inteligente
 */

const OpenAI = require('openai');
const logger = require('../utils/logger');
const openaiConfig = require('../config/openai.config');

class ContextExtractor {
  constructor() {
    this.client = new OpenAI({
      apiKey: openaiConfig.apiKey
    });
  }

  /**
   * Extrae información estructurada de los mensajes usando LLM
   */
  async extractContext(messages) {
    try {
      // Construir contexto de los mensajes
      const conversationText = messages
        .filter(msg => !msg.isBot)
        .map(msg => `Usuario: ${msg.text}`)
        .join('\n');

      if (!conversationText.trim()) {
        return null;
      }

      const prompt = `Analiza esta conversación cuidadosamente y extrae SOLO la información que puedas identificar con CERTEZA ABSOLUTA. Responde ÚNICAMENTE con un JSON válido, sin texto adicional.

CRITERIOS IMPORTANTES - SÉ EXTREMADAMENTE ESTRICTO:

- Materiales posibles: madera, cuero, lacre, alimentos, hielo
  → ⚠️ SOLO detecta material si:
    1. El usuario menciona EXPLÍCITAMENTE el material (ej: "para madera", "en cuero", "usar en lacre")
    2. O menciona contexto MUY claro e inequívoco (ej: "carpintería", "tablas de asado", "carteras de cuero", "cerrar sobres con lacre")
  → ❌ NO infieras material si:
    - Solo pregunta sobre espesor, precio, medidas generales
    - Menciona "sellos" sin contexto de material
    - No hay señal clara del material específico
  → Si no hay señal clara, material debe ser null

- Tipos de uso: 
  → commercial: si menciona emprendimiento/negocio/taller/comercial/producción/cantidad a producir
  → gift: si menciona regalo
  → personal: si no es comercial ni regalo

- Medidas: ⚠️ MUY IMPORTANTE - Solo medidas de SELLOS en formato XxXcm
  → Formato válido: "5x3cm", "4x4cm", "3x3cm", "5x3", etc.
  → NO es medida: "20 tablas", "20 0", "100 unidades", números de cantidad, precios, etc.
  → Solo marca hasSize=true si el cliente dice explícitamente una medida del SELLO (ej: "5x3cm", "quiero 4x4")
  → Si menciona cantidad de productos (ej: "necesito para 20 tablas"), hasSize debe ser false

- Diseño: ⚠️ MUY IMPORTANTE - Diseño está confirmado si:
  → 1. El cliente DESCRIBE qué quiere que tenga el sello (ej: "quiero que diga 'Mi Empresa' con un árbol", "necesito mi logo con las iniciales", "quiero un sello con mi nombre y un símbolo")
  → 2. El cliente dice "este es mi logo" o "este es el diseño" y envía una imagen
  → 3. El cliente envía una imagen que es claramente un logo/diseño (el sistema analiza la imagen)
  → NO true si solo pregunta sobre diseño sin describir ni enviar nada
  → Si el cliente describe lo que quiere, hasDesign debe ser true (aunque no tenga imagen, el equipo de diseño lo creará)

Ejemplo si pregunta "de qué espesor son?" SIN mencionar material:
{
  "material": null,
  "useCase": null,
  "hasSize": false,
  "sizeValue": null,
  "hasDesign": false,
  "designType": null
}
NOTA: Preguntar sobre espesor NO implica un material específico. Material debe ser null.

Ejemplo si menciona "carpintería" o "tablas de asado":
{
  "material": "madera",
  "useCase": "commercial",
  "hasSize": false,
  "sizeValue": null,
  "hasDesign": false,
  "designType": null
}

Ejemplo si menciona "20 tablas" o "20 0" o "tengo que marcar 20 tablas":
{
  "material": "madera",
  "useCase": "commercial",
  "hasSize": false,
  "sizeValue": null,
  "hasDesign": false,
  "designType": null
}
NOTA: "20 tablas" es cantidad de productos, NO es una medida de sello. hasSize debe ser false.

Ejemplo si menciona "5x3cm" o "quiero 4x4":
{
  "material": "madera",
  "useCase": "commercial",
  "hasSize": true,
  "sizeValue": "5x3cm",
  "hasDesign": false,
  "designType": null
}

Ejemplo si describe diseño: "quiero que diga 'Mi Empresa' con un árbol":
{
  "material": "madera",
  "useCase": "commercial",
  "hasSize": false,
  "sizeValue": null,
  "hasDesign": true,
  "designType": "text_description"
}

Ejemplo si dice "este es mi logo" y envía imagen:
{
  "material": "madera",
  "useCase": "commercial",
  "hasSize": false,
  "sizeValue": null,
  "hasDesign": true,
  "designType": "image"
}

Si no puedes identificar algo con CERTEZA, usa null. Sé estricto - NO inventes información.

Conversación:
${conversationText}

JSON:`;

      const response = await this.client.chat.completions.create({
        model: 'gpt-5-mini', // Modelo más rápido y económico para extracción
        max_completion_tokens: 300,
        temperature: 1, // GPT-5-mini solo acepta temperature: 1
        messages: [
          {
            role: 'system',
            content: `Eres un asistente que extrae información estructurada de conversaciones sobre sellos de bronce.

REGLAS CRÍTICAS DE EXTRACCIÓN:

1. MATERIAL:
   - SOLO detecta material si el usuario lo menciona EXPLÍCITAMENTE o hay contexto MUY claro
   - Ejemplos válidos: "para madera", "carpintería", "tablas de asado", "carteras de cuero"
   - NO infieras material si solo pregunta sobre espesor, precio, medidas sin mencionar material
   - Si el usuario pregunta "de qué espesor son?" sin mencionar material → material = null
   - Si no hay señal clara, material = null

2. MEDIDAS:
   - NO confundas números de cantidad con medidas de sello
   - "20 tablas", "20 0", "100 unidades" = NO son medidas de sello
   - Solo medidas válidas: "5x3cm", "4x4cm", etc. (formato XxXcm)

3. PRINCIPIO GENERAL:
   - Sé EXTREMADAMENTE estricto - si no estás 100% seguro, usa null
   - NO inventes información que no está en la conversación
   - Prefiere null sobre inferencias

Responde SOLO con JSON válido, sin explicaciones ni texto adicional.`
          },
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const responseText = response.choices[0].message.content.trim();
      
      // Limpiar respuesta (puede tener markdown code blocks)
      let jsonText = responseText;
      if (responseText.startsWith('```json')) {
        jsonText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
      } else if (responseText.startsWith('```')) {
        jsonText = responseText.replace(/```\n?/g, '');
      }

      const extracted = JSON.parse(jsonText);
      
      // Validar que las medidas sean válidas (formato XxXcm)
      // Rechazar cualquier número que no sea formato de medida de sello
      if (extracted.hasSize && extracted.sizeValue) {
        const sizeValue = extracted.sizeValue.trim();
        
        // Formato válido: XxXcm o XxX (números con x en medio)
        const sizeRegex = /^\d+(?:\.\d+)?\s*x\s*\d+(?:\.\d+)?\s*(?:cm)?$/i;
        
        // Rechazar números simples como "20", "200", "100", etc.
        const isSimpleNumber = /^\d+$/.test(sizeValue);
        
        if (!sizeRegex.test(sizeValue) || isSimpleNumber) {
          // Si no es un formato válido de medida, ignorar
          logger.warn(`Medida inválida detectada por LLM: "${sizeValue}", ignorando (no es formato XxXcm)`);
          extracted.hasSize = false;
          extracted.sizeValue = null;
        } else {
          // Normalizar formato (agregar cm si no tiene)
          if (!/cm$/i.test(sizeValue)) {
            extracted.sizeValue = sizeValue + 'cm';
          }
        }
      }
      
      logger.debug('Contexto extraído por LLM:', extracted);
      
      return extracted;
    } catch (error) {
      logger.error('Error al extraer contexto con LLM:', error);
      // Fallback a detección por keywords si falla
      return null;
    }
  }
}

module.exports = ContextExtractor;

