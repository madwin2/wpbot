/**
 * Notificador al vendedor
 * Envía resumen cuando se completa el objetivo
 */

const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');
const { formatPhoneNumber } = require('../utils/helpers');

class VendorNotifier {
  constructor(whatsappService) {
    this.whatsappService = whatsappService;
    this.vendorNumber = process.env.VENDOR_PHONE_NUMBER;
    
    if (!this.vendorNumber) {
      logger.warn('VENDOR_PHONE_NUMBER no configurado');
    }
  }

  /**
   * Notifica al vendedor con el resumen de la conversación
   */
  async notify(conversationState, customNote = null) {
    try {
      if (!this.vendorNumber) {
        logger.error('No se puede notificar: VENDOR_PHONE_NUMBER no configurado');
        return;
      }

      const summary = customNote || this.generateSummary(conversationState);
      
      // Enviar resumen
      await this.whatsappService.sendMessage(this.vendorNumber, summary);
      
      // Si hay imagen de diseño, enviarla también
      if (conversationState.designImagePath) {
        await this.whatsappService.sendImage(
          this.vendorNumber,
          conversationState.designImagePath,
          `Diseño de ${formatPhoneNumber(conversationState.number)}`
        );
      }

      logger.info(`Vendedor notificado sobre conversación de ${conversationState.number}`);
      
      // Guardar conversión
      this.logConversion(conversationState);
    } catch (error) {
      logger.error('Error al notificar al vendedor:', error);
    }
  }

  /**
   * Genera resumen de la conversación
   */
  generateSummary(conversationState) {
    const {
      number,
      material,
      useCase,
      hasDesign,
      designType,
      designDescription,
      hasSize,
      sizeValue,
      intensiveUse,
      complexDesign,
      messages
    } = conversationState;

    let summary = `🎯 NUEVO LEAD CALIFICADO\n\n`;
    
    summary += `📱 Número: ${formatPhoneNumber(number)}\n`;
    
    if (useCase) {
      const useCaseEmoji = {
        commercial: '💼',
        gift: '🎁',
        personal: '👤'
      };
      summary += `👤 Tipo: ${useCaseEmoji[useCase] || '👤'} ${useCase.toUpperCase()}\n`;
    }
    
    if (material) {
      summary += `🎨 Material: ${material.charAt(0).toUpperCase() + material.slice(1)}\n`;
    }
    
    if (hasSize && sizeValue) {
      summary += `📏 Medida: ${sizeValue}\n`;
    }
    
    if (hasDesign) {
      summary += `🖼️ Diseño: ✅ `;
      if (designType === 'image') {
        summary += `IMAGEN RECIBIDA`;
      } else if (designType === 'description') {
        summary += `DESCRIPCIÓN: ${designDescription || 'N/A'}`;
      } else {
        summary += `CONFIRMADO`;
      }
      summary += `\n`;
    }
    
    summary += `\n🔍 CONTEXTO:\n`;
    
    if (intensiveUse) {
      summary += `- Uso intensivo/comercial\n`;
    }
    
    if (complexDesign) {
      summary += `- Diseño complejo (requiere verificación técnica)\n`;
    }
    
    if (material === 'cuero') {
      const hasColdMethod = messages.some(msg => 
        msg.text && (
          msg.text.toLowerCase().includes('frío') ||
          msg.text.toLowerCase().includes('remachadora') ||
          msg.text.toLowerCase().includes('en frío')
        )
      );
      const hasHotMethod = messages.some(msg => 
        msg.text && (
          msg.text.toLowerCase().includes('caliente') ||
          msg.text.toLowerCase().includes('hornalla') ||
          msg.text.toLowerCase().includes('en caliente')
        )
      );
      
      if (hasColdMethod) summary += `- Prefiere trabajo en frío\n`;
      if (hasHotMethod) summary += `- Prefiere trabajo en caliente\n`;
    }
    
    // Extraer contexto adicional de mensajes
    const clientMessages = messages
      .filter(msg => !msg.isBot)
      .slice(-3)
      .map(msg => msg.text)
      .join(' ');
    
    if (clientMessages.length > 0 && clientMessages.length < 200) {
      summary += `- Contexto: "${clientMessages.substring(0, 150)}${clientMessages.length > 150 ? '...' : ''}"\n`;
    }
    
    summary += `\n⚡ PRÓXIMO PASO:\n`;
    summary += `1. Verificar viabilidad técnica del diseño\n`;
    summary += `2. Armar muestra digital\n`;
    summary += `3. Presupuesto completo\n`;
    
    return summary;
  }

  /**
   * Guarda conversión en log
   */
  logConversion(conversationState) {
    try {
      const conversionsPath = path.join(process.cwd(), 'src/data/conversions.json');
      const conversionsDir = path.dirname(conversionsPath);
      
      if (!fs.existsSync(conversionsDir)) {
        fs.mkdirSync(conversionsDir, { recursive: true });
      }

      let conversions = [];
      if (fs.existsSync(conversionsPath)) {
        conversions = JSON.parse(fs.readFileSync(conversionsPath, 'utf8'));
      }

      conversions.push({
        number: conversationState.number,
        timestamp: new Date().toISOString(),
        material: conversationState.material,
        useCase: conversationState.useCase,
        sizeValue: conversationState.sizeValue,
        hasImage: !!conversationState.designImagePath,
        messageCount: conversationState.messages.length
      });

      fs.writeFileSync(conversionsPath, JSON.stringify(conversions, null, 2));
      logger.info('Conversión guardada en log');
    } catch (error) {
      logger.error('Error al guardar conversión:', error);
    }
  }
}

module.exports = VendorNotifier;

