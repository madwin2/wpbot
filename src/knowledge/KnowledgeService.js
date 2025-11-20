/**
 * Servicio de Base de Conocimiento (RAG)
 * Carga y busca información verificada de archivos .md
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class KnowledgeService {
  constructor() {
    this.knowledgeBase = new Map(); // Cache en memoria
    this.knowledgePath = process.env.KNOWLEDGE_BASE_PATH || path.join(__dirname, 'base');
    this.cacheEnabled = process.env.KNOWLEDGE_CACHE_ENABLED !== 'false';
    
    // Cargar conocimiento al inicializar
    this.loadKnowledge();
  }

  /**
   * Carga todos los archivos .md de la base de conocimiento
   */
  loadKnowledge() {
    try {
      if (!fs.existsSync(this.knowledgePath)) {
        logger.warn(`Ruta de conocimiento no existe: ${this.knowledgePath}`);
        return;
      }

      const files = fs.readdirSync(this.knowledgePath)
        .filter(file => file.endsWith('.md'));

      logger.info(`Cargando ${files.length} archivos de conocimiento...`);

      for (const file of files) {
        try {
          const filePath = path.join(this.knowledgePath, file);
          const content = fs.readFileSync(filePath, 'utf8');
          const knowledge = this.parseMarkdown(content);
          
          if (knowledge) {
            this.knowledgeBase.set(knowledge.id, knowledge);
            logger.debug(`Conocimiento cargado: ${knowledge.id} (${knowledge.aliases.length} aliases)`);
          }
        } catch (error) {
          logger.error(`Error al cargar ${file}:`, error.message);
        }
      }

      logger.info(`✅ Base de conocimiento cargada: ${this.knowledgeBase.size} documentos`);
    } catch (error) {
      logger.error('Error al cargar base de conocimiento:', error);
    }
  }

  /**
   * Parsea un archivo .md con frontmatter
   */
  parseMarkdown(content) {
    const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
    const match = content.match(frontmatterRegex);

    if (!match) {
      return null;
    }

    const frontmatter = match[1];
    const body = match[2].trim();

    // Parsear frontmatter
    const metadata = {};
    const lines = frontmatter.split('\n');
    
    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex === -1) continue;

      const key = line.substring(0, colonIndex).trim();
      let value = line.substring(colonIndex + 1).trim();

      // Manejar arrays (aliases) - formato YAML con líneas que empiezan con "-"
      if (key === 'aliases') {
        metadata.aliases = [];
        // Buscar todas las líneas que siguen después de "aliases:" y empiezan con "-"
        const lines = frontmatter.split('\n');
        let foundAliases = false;
        
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('aliases:')) {
            foundAliases = true;
            continue;
          }
          if (foundAliases && trimmed.startsWith('-')) {
            const alias = trimmed.replace(/^-\s*/, '').replace(/['"]/g, '').trim();
            if (alias) {
              metadata.aliases.push(alias);
            }
          } else if (foundAliases && trimmed && !trimmed.startsWith('-')) {
            // Si encontramos una línea que no es alias después de empezar, parar
            break;
          }
        }
      } else {
        // Remover comillas si existen
        value = value.replace(/^['"]|['"]$/g, '');
        metadata[key] = value;
      }
    }

    return {
      id: metadata.id || '',
      category: metadata.category || '',
      visibility: metadata.visibility || 'public',
      aliases: metadata.aliases || [],
      content: body,
      updated: metadata.updated || null
    };
  }

  /**
   * Normaliza texto para búsqueda (lowercase, quitar acentos básicos)
   */
  normalizeText(text) {
    if (!text) return '';
    
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Quitar acentos
      .trim();
  }

  /**
   * Busca conocimiento relevante según el mensaje del usuario
   */
  async searchKnowledge(userMessage, category = null) {
    if (!userMessage || !userMessage.trim()) {
      return [];
    }

    const normalizedMessage = this.normalizeText(userMessage);
    const results = [];

    // Buscar en todos los documentos
    for (const [id, knowledge] of this.knowledgeBase.entries()) {
      // Filtrar por categoría si se especifica
      if (category && knowledge.category !== category) {
        continue;
      }

      // Buscar coincidencias en aliases
      let matchScore = 0;
      let matchedAlias = null;

      for (const alias of knowledge.aliases) {
        const normalizedAlias = this.normalizeText(alias);
        
        // Coincidencia exacta
        if (normalizedMessage === normalizedAlias) {
          matchScore = 100;
          matchedAlias = alias;
          break;
        }
        
        // Extraer palabras clave del alias (sin signos de puntuación)
        const aliasWords = normalizedAlias
          .replace(/[.,!?;:()\[\]{}'"]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length > 2);
        
        // Extraer palabras clave del mensaje
        const messageWords = normalizedMessage
          .replace(/[.,!?;:()\[\]{}'"]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length > 2);
        
        // Si todas las palabras clave del alias están en el mensaje, es un match fuerte
        if (aliasWords.length > 0) {
          const matchingWords = aliasWords.filter(aw => 
            messageWords.some(mw => mw.includes(aw) || aw.includes(mw))
          );
          
          if (matchingWords.length === aliasWords.length) {
            // Match perfecto de palabras clave
            const score = (matchingWords.length / aliasWords.length) * 90;
            if (score > matchScore) {
              matchScore = score;
              matchedAlias = alias;
            }
          } else if (matchingWords.length >= aliasWords.length * 0.7) {
            // Match parcial (al menos 70% de las palabras)
            const score = (matchingWords.length / aliasWords.length) * 70;
            if (score > matchScore) {
              matchScore = score;
              matchedAlias = alias;
            }
          }
        }
        
        // Coincidencia parcial simple (fallback)
        if (normalizedMessage.includes(normalizedAlias) || normalizedAlias.includes(normalizedMessage)) {
          const score = Math.min(normalizedAlias.length, normalizedMessage.length) / Math.max(normalizedAlias.length, normalizedMessage.length) * 60;
          if (score > matchScore) {
            matchScore = score;
            matchedAlias = alias;
          }
        }
      }

      // También buscar palabras clave en el contenido si no hay match en aliases
      if (matchScore === 0) {
        const contentWords = knowledge.content.toLowerCase().split(/\s+/);
        const messageWords = normalizedMessage.split(/\s+/);
        const commonWords = messageWords.filter(word => 
          word.length > 3 && contentWords.some(cw => cw.includes(word) || word.includes(cw))
        );
        
        if (commonWords.length > 0) {
          matchScore = commonWords.length * 10; // Score más bajo que aliases
        }
      }

      if (matchScore > 0) {
        results.push({
          id: knowledge.id,
          category: knowledge.category,
          content: knowledge.content,
          matchScore,
          matchedAlias
        });
      }
    }

    // Ordenar por score y retornar máximo 3
    results.sort((a, b) => b.matchScore - a.matchScore);
    return results.slice(0, 3);
  }

  /**
   * Obtiene conocimiento por ID
   */
  getKnowledgeById(id) {
    return this.knowledgeBase.get(id) || null;
  }

  /**
   * Recarga la base de conocimiento (útil para desarrollo)
   */
  reload() {
    this.knowledgeBase.clear();
    this.loadKnowledge();
    logger.info('Base de conocimiento recargada');
  }
}

module.exports = KnowledgeService;

