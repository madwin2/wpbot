/**
 * Entry point del chatbot de WhatsApp
 * Orquesta todos los servicios
 */

require('dotenv').config();
const logger = require('./utils/logger');
const WhatsAppService = require('./services/WhatsAppService');
const OpenAIService = require('./services/OpenAIService');
const ConversationManager = require('./services/ConversationManager');
const MessageProcessor = require('./services/MessageProcessor');
const MediaProcessor = require('./services/MediaProcessor');
const VendorNotifier = require('./services/VendorNotifier');
const LeadFollowUpService = require('./services/LeadFollowUpService');
const KnowledgeService = require('./knowledge/KnowledgeService');
const QRServer = require('./server');
const OpenAI = require('openai');

class ChatbotApp {
  constructor() {
    this.whatsappService = null;
    this.openaiService = null;
    this.conversationManager = null;
    this.messageProcessor = null;
    this.mediaProcessor = null;
    this.vendorNotifier = null;
    this.leadFollowUpService = null;
    this.openaiClient = null;
    this.qrServer = null;
    
    this.isRunning = false;
  }

  /**
   * Inicializa el chatbot
   */
  async initialize() {
    try {
      logger.info('🚀 Iniciando chatbot de ventas Alcohn...');

      // Validar variables de entorno críticas
      this.validateEnvironment();

      // Inicializar OpenAI client (para Whisper - ya está en OpenAIService para GPT)
      if (process.env.OPENAI_API_KEY) {
        this.openaiClient = new OpenAI({
          apiKey: process.env.OPENAI_API_KEY
        });
        logger.info('OpenAI client inicializado (para transcripción de audios)');
      } else {
        logger.warn('OPENAI_API_KEY no configurada - transcripción de audios deshabilitada');
      }

      // Inicializar KnowledgeService (RAG)
      this.knowledgeService = new KnowledgeService();
      logger.info('KnowledgeService inicializado');

      // Inicializar servicios
      this.openaiService = new OpenAIService(this.knowledgeService);
      logger.info('OpenAIService inicializado');

      this.whatsappService = new WhatsAppService();
      
      this.conversationManager = new ConversationManager(this.whatsappService);
      logger.info('ConversationManager inicializado');
      
      // Configurar servidor web para QR code y logs
      // Siempre habilitado (puede deshabilitarse con ENABLE_WEB_SERVER=false)
      if (process.env.ENABLE_WEB_SERVER !== 'false') {
        this.qrServer = new QRServer(this.whatsappService, this.conversationManager);
        
        // Escuchar eventos de QR y estado de WhatsApp
        this.whatsappService.on('qr', (qr) => {
          if (this.qrServer) {
            this.qrServer.updateQR(qr);
          }
        });
        
        this.whatsappService.on('ready', () => {
          if (this.qrServer) {
            this.qrServer.updateReadyStatus(true);
          }
        });
        
        this.whatsappService.on('disconnected', () => {
          if (this.qrServer) {
            this.qrServer.updateReadyStatus(false);
          }
        });
        
        // Iniciar servidor web
        this.qrServer.start();
        logger.info('Servidor web iniciado (QR code y logs disponibles)');
        
        // Emitir evento de inicialización
        const eventLogger = require('./utils/eventLogger');
        eventLogger.whatsappStatusChanged('bot_initialized', {
          message: 'Bot de WhatsApp inicializado correctamente'
        });
      } else {
        logger.info('Servidor web deshabilitado (ENABLE_WEB_SERVER=false)');
      }
      
      await this.whatsappService.initialize();
      logger.info('WhatsAppService inicializado');

      this.vendorNotifier = new VendorNotifier(this.whatsappService);
      logger.info('VendorNotifier inicializado');

      this.mediaProcessor = new MediaProcessor(this.openaiService, this.openaiClient);
      logger.info('MediaProcessor inicializado');

      this.messageProcessor = new MessageProcessor(
        this.whatsappService,
        this.conversationManager,
        this.openaiService,
        this.mediaProcessor,
        this.vendorNotifier
      );
      logger.info('MessageProcessor inicializado');

      // Esperar a que WhatsApp esté completamente listo antes de iniciar el servicio de seguimiento
      this.whatsappService.once('ready', () => {
        logger.info('WhatsApp listo, iniciando servicio de seguimiento...');
        // Inicializar servicio de seguimiento de leads DESPUÉS de que WhatsApp esté listo
        this.leadFollowUpService = new LeadFollowUpService(
          this.whatsappService,
          this.conversationManager
        );
        logger.info('LeadFollowUpService inicializado y ejecutándose');
      });

      // Configurar limpieza periódica de conversaciones abandonadas
      this.setupCleanup();

      this.isRunning = true;
      logger.info('✅ Chatbot inicializado correctamente');
      
    } catch (error) {
      logger.error('❌ Error al inicializar chatbot:', error);
      throw error;
    }
  }

  /**
   * Valida variables de entorno críticas
   */
  validateEnvironment() {
    const required = ['OPENAI_API_KEY', 'VENDOR_PHONE_NUMBER'];
    const missing = [];

    for (const key of required) {
      if (!process.env[key]) {
        missing.push(key);
      }
    }

    if (missing.length > 0) {
      throw new Error(
        `Variables de entorno faltantes: ${missing.join(', ')}\n` +
        'Por favor, configura estas variables en tu archivo .env'
      );
    }
  }

  /**
   * Configura limpieza periódica de conversaciones abandonadas
   */
  setupCleanup() {
    // Limpiar cada hora
    setInterval(() => {
      try {
        const timeout = parseInt(process.env.CONVERSATION_TIMEOUT) || 24 * 60 * 60 * 1000;
        const cleaned = this.conversationManager.cleanupAbandoned(timeout);
        if (cleaned > 0) {
          logger.info(`Limpieza automática: ${cleaned} conversación(es) marcada(s) como abandonadas`);
        }
      } catch (error) {
        logger.error('Error en limpieza automática:', error);
      }
    }, 60 * 60 * 1000); // Cada hora

    logger.info('Limpieza automática configurada (cada hora)');
  }

  /**
   * Cierra el chatbot correctamente
   */
  async shutdown() {
    try {
      logger.info('Cerrando chatbot...');
      
      if (this.whatsappService) {
        await this.whatsappService.destroy();
      }
      
      if (this.conversationManager) {
        this.conversationManager.saveConversations();
      }
      
      this.isRunning = false;
      logger.info('Chatbot cerrado correctamente');
      
      process.exit(0);
    } catch (error) {
      logger.error('Error al cerrar chatbot:', error);
      process.exit(1);
    }
  }
}

// Manejo de señales para cierre limpio
process.on('SIGINT', async () => {
  logger.info('Recibida señal SIGINT, cerrando...');
  if (app) {
    await app.shutdown();
  }
});

process.on('SIGTERM', async () => {
  logger.info('Recibida señal SIGTERM, cerrando...');
  if (app) {
    await app.shutdown();
  }
});

// Manejo de errores no capturados
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

// Inicializar y ejecutar
const app = new ChatbotApp();

app.initialize()
  .then(() => {
    logger.info('🎉 Chatbot en ejecución. Esperando mensajes...');
  })
  .catch((error) => {
    logger.error('Error fatal al iniciar:', error);
    process.exit(1);
  });

module.exports = ChatbotApp;

