/**
 * Script de prueba para simular el flujo de chat
 * Prueba el embudo completo sin necesidad de WhatsApp
 */

require('dotenv').config();
const readline = require('readline');
const logger = require('./utils/logger');
const OpenAIService = require('./services/OpenAIService');
const ConversationManager = require('./services/ConversationManager');
const MediaProcessor = require('./services/MediaProcessor');
const { detectMaterial, extractSize } = require('./utils/validators');

// Configurar readline para entrada interactiva
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

// Simular número de teléfono para la prueba
const TEST_NUMBER = '+5492234567890';

class ChatTester {
  constructor() {
    this.openaiService = null;
    this.conversationManager = null;
    this.mediaProcessor = null;
    this.conversationState = null;
    this.isFirstMessage = true;
  }

  async initialize() {
    try {
      console.log('🚀 Inicializando prueba de chat...\n');

      // Validar API key
      if (!process.env.OPENAI_API_KEY) {
        console.error('❌ ERROR: OPENAI_API_KEY no está configurada en .env');
        process.exit(1);
      }

      // Inicializar servicios
      this.openaiService = new OpenAIService();
      console.log('✅ OpenAIService inicializado');

      this.conversationManager = new ConversationManager();
      console.log('✅ ConversationManager inicializado');

      this.mediaProcessor = new MediaProcessor(this.openaiService, null);
      console.log('✅ MediaProcessor inicializado\n');

      // Crear conversación de prueba
      this.conversationState = this.conversationManager.createConversation(TEST_NUMBER);
      console.log('✅ Conversación de prueba creada\n');

      console.log('═══════════════════════════════════════════════════════');
      console.log('💬 PRUEBA DE CHAT - Escribe tus mensajes');
      console.log('═══════════════════════════════════════════════════════');
      console.log('💡 Sugerencias para probar:');
      console.log('   - "info sellos" (trigger)');
      console.log('   - "para cuero" o "para madera"');
      console.log('   - "5x3cm" (medida)');
      console.log('   - "tengo el logo" (diseño)');
      console.log('   - Escribe "exit" para salir\n');
      console.log('═══════════════════════════════════════════════════════\n');

      return true;
    } catch (error) {
      console.error('❌ Error al inicializar:', error.message);
      throw error;
    }
  }

  async processMessage(userInput) {
    try {
      // Verificar si la conversación está activa (no desactivada después de handoff)
      if (!this.conversationManager.isActive(TEST_NUMBER)) {
        console.log('\n⚠️  La conversación ya fue completada (handoff realizado).');
        console.log('⚠️  El bot está desactivado y no responderá más mensajes.');
        console.log('💡 Tip: Escribe "exit" para salir o reinicia el test para empezar de nuevo.\n');
        return null;
      }

      // Simular mensaje entrante
      const messageData = {
        from: TEST_NUMBER,
        text: userInput,
        type: 'text',
        hasMedia: false,
        media: null
      };

      // Agregar mensaje al estado
      this.conversationState.addMessage(userInput, false);

      // Analizar contexto con LLM (ahora es async)
      // El LLM determinará TODO el estado, no usamos detección rígida
      await this.conversationManager.analyzeAndUpdateContext(this.conversationState, {});
      
      // Mostrar lo que detectó el LLM
      if (this.conversationState.material) {
        console.log(`📌 Material detectado por LLM: ${this.conversationState.material}`);
      }
      if (this.conversationState.hasSize && this.conversationState.sizeValue) {
        console.log(`📌 Medida detectada por LLM: ${this.conversationState.sizeValue}`);
      }
      if (this.conversationState.hasDesign) {
        console.log('📌 Diseño detectado por LLM');
      }

      // Preparar mensajes agrupados (simulando el agrupamiento)
      const groupedMessages = [messageData];

      // Generar respuesta con OpenAI
      console.log('\n🤖 Generando respuesta con OpenAI...');
      const response = await this.openaiService.generateResponse(
        this.conversationState,
        groupedMessages
      );

      // Agregar respuesta al estado
      this.conversationState.addMessage(response.text, true);

      // Actualizar estado
      this.conversationManager.updateConversation(TEST_NUMBER, {});

      // Mostrar respuesta
      console.log('\n🤖 Bot:');
      console.log('─'.repeat(50));
      console.log(response.text);
      console.log('─'.repeat(50));

      // Mostrar estado actual
      this.showConversationState();

      // Verificar handoff y desactivar
      if (response.hasHandoff) {
        console.log('\n🎯 HANDOFF DETECTADO - Objetivo cumplido!');
        console.log('✅ El bot notificaría al vendedor ahora');
        console.log('🔒 Desactivando bot para esta conversación...');
        
        // Desactivar la conversación (igual que en el sistema real)
        this.conversationManager.deactivate(TEST_NUMBER);
        
        console.log('⚠️  A partir de ahora, el bot NO responderá más mensajes.');
        console.log('💡 Tip: Escribe "exit" para salir o reinicia el test para empezar de nuevo.\n');
      }

      return response;
    } catch (error) {
      console.error('\n❌ Error al procesar mensaje:', error.message);
      if (error.response) {
        console.error('Detalles:', error.response.data);
      }
      return null;
    }
  }

  showConversationState() {
    console.log('\n📊 Estado de la conversación:');
    console.log(`   Fase: ${this.conversationState.phase}`);
    console.log(`   Material: ${this.conversationState.material || 'No detectado'}`);
    console.log(`   Tiene diseño: ${this.conversationState.hasDesign ? '✅' : '❌'}`);
    console.log(`   Tiene medida: ${this.conversationState.hasSize ? '✅' : '❌'}`);
    if (this.conversationState.sizeValue) {
      console.log(`   Medida: ${this.conversationState.sizeValue}`);
    }
    console.log(`   Objetivo completo: ${this.conversationState.isObjectiveComplete() ? '✅' : '❌'}`);
    console.log('');
  }

  async start() {
    await this.initialize();

    const askQuestion = () => {
      rl.question('👤 Tú: ', async (input) => {
        if (input.toLowerCase().trim() === 'exit' || input.toLowerCase().trim() === 'salir') {
          console.log('\n👋 Cerrando prueba...');
          this.showFinalStats();
          rl.close();
          process.exit(0);
        }

        if (input.trim()) {
          await this.processMessage(input.trim());
        }

        // Solo seguir preguntando si la conversación sigue activa
        if (this.conversationManager.isActive(TEST_NUMBER)) {
          askQuestion();
        } else {
          // Si está desactivada, solo mostrar mensaje y esperar exit
          console.log('\n💡 La conversación está completada. Escribe "exit" para salir.\n');
          askQuestion(); // Seguir preguntando solo para permitir "exit"
        }
      });
    };

    // Si es el primer mensaje, simular trigger
    if (this.isFirstMessage) {
      console.log('\n💡 Simulando mensaje trigger inicial...\n');
      await this.processMessage('info sellos');
      this.isFirstMessage = false;
    }

    askQuestion();
  }

  showFinalStats() {
    console.log('\n═══════════════════════════════════════════════════════');
    console.log('📈 ESTADÍSTICAS DE LA PRUEBA');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`Total de mensajes: ${this.conversationState.messages.length}`);
    console.log(`Mensajes del bot: ${this.conversationState.messages.filter(m => m.isBot).length}`);
    console.log(`Mensajes del usuario: ${this.conversationState.messages.filter(m => !m.isBot).length}`);
    console.log(`Fase final: ${this.conversationState.phase}`);
    console.log(`Objetivo cumplido: ${this.conversationState.isObjectiveComplete() ? '✅ SÍ' : '❌ NO'}`);
    console.log('═══════════════════════════════════════════════════════\n');
  }
}

// Ejecutar prueba
const tester = new ChatTester();

tester.start().catch((error) => {
  console.error('❌ Error fatal:', error);
  process.exit(1);
});

// Manejar cierre
process.on('SIGINT', () => {
  console.log('\n\n👋 Cerrando prueba...');
  tester.showFinalStats();
  rl.close();
  process.exit(0);
});

