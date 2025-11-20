/**
 * Procesador de media
 * Procesa imágenes y audios
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class MediaProcessor {
  constructor(openaiService, openaiClient = null) {
    this.openaiService = openaiService;
    this.openaiClient = openaiClient;
    this.designsPath = path.join(process.cwd(), 'media/designs');
    
    // Crear directorio si no existe
    if (!fs.existsSync(this.designsPath)) {
      fs.mkdirSync(this.designsPath, { recursive: true });
    }
  }

  /**
   * Procesa una imagen
   */
  async processImage(mediaData, conversationState) {
    try {
      logger.info(`📸 Iniciando procesamiento de imagen para ${conversationState.number}`);
      
      if (!mediaData || !mediaData.data) {
        logger.error(`❌ Media data inválida para ${conversationState.number}:`, {
          hasMediaData: !!mediaData,
          hasData: !!(mediaData && mediaData.data),
          mimetype: mediaData?.mimetype
        });
        return null;
      }

      logger.info(`📦 Convirtiendo imagen de base64 a buffer (${mediaData.data.length} chars)...`);
      // Convertir base64 a buffer
      const imageBuffer = Buffer.from(mediaData.data, 'base64');
      logger.info(`✅ Buffer creado: ${imageBuffer.length} bytes`);
      
      // Guardar imagen
      logger.info(`💾 Guardando imagen para ${conversationState.number}...`);
      const imagePath = await this.saveImage(imageBuffer, conversationState.number);
      logger.info(`✅ Imagen guardada en: ${imagePath}`);
      
      // Analizar con OpenAI Vision
      logger.info(`🤖 Analizando imagen con OpenAI Vision para ${conversationState.number}...`);
      const analysis = await this.openaiService.analyzeImage(
        imageBuffer,
        'Analiza esta imagen. ¿Es un logo, diseño o marca comercial? Describe brevemente qué contiene. Si tiene texto, extráelo.'
      );

      if (!analysis) {
        logger.error(`❌ OpenAI Vision retornó null para ${conversationState.number}`);
        return null;
      }

      logger.info(`✅ Análisis de OpenAI Vision completo para ${conversationState.number}: "${analysis.substring(0, 100)}..."`);

      // Determinar si parece ser un diseño
      const isDesign = this.isLikelyDesign(analysis);

      logger.info(`✅ Imagen procesada para ${conversationState.number}. Es diseño: ${isDesign}`);
      
      // Emitir evento si es diseño
      if (isDesign) {
        const eventLogger = require('../utils/eventLogger');
        eventLogger.designReceived(conversationState.number);
      }

      return {
        isDesign,
        description: analysis,
        imagePath
      };
    } catch (error) {
      logger.error(`❌ Error crítico al procesar imagen para ${conversationState.number}:`, {
        error: error.message,
        stack: error.stack,
        hasMediaData: !!mediaData,
        hasData: !!(mediaData && mediaData.data),
        mimetype: mediaData?.mimetype
      });
      // Retornar null en vez de lanzar el error, para que el bot pueda continuar
      return null;
    }
  }

  /**
   * Determina si una imagen parece ser un diseño/logo
   */
  isLikelyDesign(analysis) {
    if (!analysis) return false;
    
    const lowerAnalysis = analysis.toLowerCase();
    
    // Palabras clave que indican que es un diseño
    const designKeywords = [
      'logo',
      'diseño',
      'marca',
      'texto',
      'letras',
      'símbolo',
      'emblema',
      'insignia',
      'iniciales',
      'nombre',
      'sello'
    ];

    return designKeywords.some(keyword => lowerAnalysis.includes(keyword));
  }

  /**
   * Guarda una imagen en disco
   */
  async saveImage(imageBuffer, number) {
    try {
      const timestamp = Date.now();
      const filename = `${number.replace(/[^0-9]/g, '')}_${timestamp}.jpg`;
      const filePath = path.join(this.designsPath, filename);
      
      fs.writeFileSync(filePath, imageBuffer);
      
      logger.debug(`Imagen guardada: ${filePath}`);
      return filePath;
    } catch (error) {
      logger.error('Error al guardar imagen:', error);
      return null;
    }
  }

  /**
   * Transcribe un audio usando Whisper API
   */
  async transcribeAudio(mediaData, number = null) {
    const logPrefix = `[Audio ${number || 'usuario'}]`;
    
    try {
      // Verificar que OpenAI client esté configurado
      if (!this.openaiClient) {
        logger.error(`${logPrefix} OpenAI client no configurado, no se puede transcribir audio`);
        return null;
      }

      // Verificar que mediaData tenga datos
      if (!mediaData) {
        logger.error(`${logPrefix} Media data es null o undefined`);
        return null;
      }

      if (!mediaData.data) {
        logger.error(`${logPrefix} Media data no tiene propiedad 'data'`, {
          mediaKeys: Object.keys(mediaData),
          mimetype: mediaData.mimetype,
          filename: mediaData.filename
        });
        return null;
      }

      logger.info(`${logPrefix} Iniciando transcripción de audio...`);
      logger.debug(`${logPrefix} Media data keys:`, Object.keys(mediaData));
      logger.debug(`${logPrefix} Mimetype: ${mediaData.mimetype || 'no especificado'}`);
      logger.debug(`${logPrefix} Filename: ${mediaData.filename || 'no especificado'}`);
      logger.debug(`${logPrefix} Data length (base64): ${mediaData.data.length} caracteres`);

      // Convertir base64 a buffer
      let audioBuffer;
      try {
        audioBuffer = Buffer.from(mediaData.data, 'base64');
        logger.debug(`${logPrefix} Buffer creado: ${audioBuffer.length} bytes`);
        
        if (audioBuffer.length === 0) {
          logger.error(`${logPrefix} Buffer de audio está vacío después de convertir desde base64`);
          return null;
        }
      } catch (bufferError) {
        logger.error(`${logPrefix} Error al convertir base64 a buffer:`, bufferError);
        return null;
      }
      
      // Determinar extensión del archivo basado en mimetype
      let fileExtension = 'ogg'; // Por defecto .ogg (formato común de WhatsApp)
      if (mediaData.mimetype) {
        if (mediaData.mimetype.includes('ogg') || mediaData.mimetype.includes('opus')) {
          fileExtension = 'ogg';
        } else if (mediaData.mimetype.includes('mp3')) {
          fileExtension = 'mp3';
        } else if (mediaData.mimetype.includes('wav')) {
          fileExtension = 'wav';
        } else if (mediaData.mimetype.includes('m4a') || mediaData.mimetype.includes('mp4')) {
          fileExtension = 'm4a';
        } else if (mediaData.mimetype.includes('webm')) {
          fileExtension = 'webm';
        }
        logger.info(`${logPrefix} Formato detectado: ${mediaData.mimetype} -> extensión: .${fileExtension}`);
      } else {
        logger.warn(`${logPrefix} No se especificó mimetype, usando .ogg por defecto`);
      }
      
      // Guardar temporalmente
      const tempPath = path.join(process.cwd(), 'media/temp', `audio_${Date.now()}.${fileExtension}`);
      const tempDir = path.dirname(tempPath);
      
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
        logger.debug(`${logPrefix} Directorio temporal creado: ${tempDir}`);
      }
      
      try {
        fs.writeFileSync(tempPath, audioBuffer);
        const fileStats = fs.statSync(tempPath);
        logger.info(`${logPrefix} Archivo temporal guardado: ${tempPath} (${fileStats.size} bytes)`);
        
        if (fileStats.size === 0) {
          logger.error(`${logPrefix} Archivo temporal está vacío`);
          fs.unlinkSync(tempPath);
          return null;
        }
      } catch (writeError) {
        logger.error(`${logPrefix} Error al guardar archivo temporal:`, writeError);
        return null;
      }

      try {
        logger.info(`${logPrefix} Enviando audio a OpenAI API (transcripciones)...`);
        
        // Transcribir con OpenAI API (usa Whisper internamente)
        // Formatos soportados oficialmente: mp3, mp4, mpeg, mpga, m4a, wav, webm
        // WhatsApp envía .ogg (Opus) que puede no ser compatible directamente
        // Intentamos enviarlo y veremos el error específico si falla
        
        // Crear un objeto File-like para la API
        // La API de OpenAI espera un File object o un stream con el nombre del archivo
        const fileStream = fs.createReadStream(tempPath);
        // Agregar el nombre del archivo al stream para que OpenAI pueda detectar el formato
        fileStream.path = tempPath;
        
        const transcription = await this.openaiClient.audio.transcriptions.create({
          file: fileStream,
          model: 'whisper-1',
          language: 'es',
          response_format: 'text'
        });

        // Limpiar archivo temporal
        try {
          fs.unlinkSync(tempPath);
          logger.debug(`${logPrefix} Archivo temporal eliminado`);
        } catch (unlinkError) {
          logger.warn(`${logPrefix} Error al eliminar archivo temporal (no crítico):`, unlinkError.message);
        }

        const transcriptionText = transcription.text || transcription || '';
        
        if (!transcriptionText || transcriptionText.trim().length === 0) {
          logger.warn(`${logPrefix} Transcripción recibida pero está vacía`);
          return null;
        }
        
        logger.info(`${logPrefix} ✅ Transcripción exitosa (${transcriptionText.length} caracteres): "${transcriptionText.substring(0, 100)}..."`);
        
        // Emitir evento de audio recibido solo si hay número y transcripción exitosa
        if (number && transcriptionText) {
          const eventLogger = require('../utils/eventLogger');
          eventLogger.audioReceived(number, transcriptionText);
        }
        
        return transcriptionText;
      } catch (apiError) {
        // Limpiar archivo temporal en caso de error
        try {
          if (fs.existsSync(tempPath)) {
            fs.unlinkSync(tempPath);
            logger.debug(`${logPrefix} Archivo temporal eliminado después de error`);
          }
        } catch (unlinkError) {
          logger.warn(`${logPrefix} Error al eliminar archivo temporal después de error:`, unlinkError.message);
        }
        
        // Log detallado del error de la API
        logger.error(`${logPrefix} ❌ Error de Whisper API:`, {
          message: apiError.message,
          status: apiError.status,
          statusText: apiError.statusText,
          code: apiError.code,
          type: apiError.type,
          response: apiError.response ? {
            status: apiError.response.status,
            statusText: apiError.response.statusText,
            data: typeof apiError.response.data === 'string' 
              ? apiError.response.data.substring(0, 200) 
              : apiError.response.data
          } : null
        });
        
        // Si el error es por formato no soportado, sugerir solución
        if (apiError.message && (
          apiError.message.includes('format') || 
          apiError.message.includes('unsupported') ||
          apiError.message.includes('invalid')
        )) {
          logger.error(`${logPrefix} ⚠️ Posible problema de formato de audio. WhatsApp envía .ogg (Opus) que puede no ser compatible directamente con Whisper.`);
          logger.error(`${logPrefix} 💡 Solución sugerida: Convertir el audio a .mp3 o .wav antes de enviarlo a Whisper.`);
        }
        
        throw apiError;
      }
    } catch (error) {
      logger.error(`${logPrefix} ❌ Error general al transcribir audio:`, {
        message: error.message,
        stack: error.stack,
        name: error.name
      });
      return null;
    }
  }
}

module.exports = MediaProcessor;

