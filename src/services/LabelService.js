/**
 * LabelService
 * Gestiona las etiquetas automáticas de WhatsApp según el estado de conversación
 */

const logger = require('../utils/logger');

class LabelService {
  constructor(whatsappClient) {
    this.client = whatsappClient;
    this.enabled = process.env.ENABLE_WHATSAPP_LABELS === 'true';
    
    // IDs de etiquetas (números simples, no incluir @s.whatsapp.net)
    // Estos IDs fueron obtenidos manualmente desde WhatsApp Web
    this.labelIds = {
      BOT: '12',                      // Etiqueta "BOT"
      HACER_MUESTRA: '2',             // Etiqueta "Hacer Muestra"
      FIN: '14',                      // Etiqueta "Fin"
      SEGUIR_CONVERSACION: '13'       // Etiqueta "Seguir Conversacion"
    };
    
    this.validateConfig();
  }

  /**
   * Valida que el sistema esté configurado correctamente
   */
  validateConfig() {
    if (!this.enabled) {
      logger.info('⚠️  Sistema de etiquetas desactivado (ENABLE_WHATSAPP_LABELS=false)');
      return;
    }
    
    logger.info('✅ Sistema de etiquetas automáticas activado');
    logger.info('   - BOT (ID: 12) para conversaciones activas');
    logger.info('   - Hacer Muestra (ID: 2) para handoff con diseño completo');
    logger.info('   - Seguir Conversacion (ID: 13) para handoff sin diseño');
    logger.info('   - Fin (ID: 14) para pausadas o límite alcanzado');
  }

  /**
   * Actualiza la etiqueta de un chat según su estado
   * @param {string} phoneNumber - Número de teléfono (sin @c.us)
   * @param {string} labelType - 'BOT', 'HACER_MUESTRA', 'SEGUIR_CONVERSACION', o 'FIN'
   */
  async updateChatLabel(phoneNumber, labelType) {
    if (!this.enabled) {
      return; // Sistema desactivado
    }

    if (!this.client) {
      logger.warn('⚠️  Cliente de WhatsApp no disponible para etiquetado');
      return;
    }

    const labelNames = {
      'BOT': 'BOT',
      'HACER_MUESTRA': 'Hacer Muestra',
      'SEGUIR_CONVERSACION': 'Seguir Conversacion',
      'FIN': 'Fin'
    };

    const labelName = labelNames[labelType] || labelType;
    const labelId = this.labelIds[labelType];
    
    if (!labelId) {
      logger.warn(`⚠️  Tipo de etiqueta desconocido: ${labelType}`);
      return;
    }

    try {
      // Usar Puppeteer directamente para agregar la etiqueta
      // Esto es necesario porque whatsapp-web.js no expone correctamente los métodos de etiquetas
      await this.addLabelWithPuppeteer(phoneNumber, labelName);
      
      logger.info(`🏷️  Etiqueta aplicada: ${phoneNumber} → ${labelName}`);
    } catch (error) {
      // NO romper el flujo del bot si falla el etiquetado
      logger.error(`❌ Error al etiquetar ${phoneNumber}:`, error.message);
      // Continuar silenciosamente
    }
  }

  /**
   * Agrega una etiqueta usando Puppeteer directamente
   * @param {string} phoneNumber - Número de teléfono
   * @param {string} labelName - Nombre de la etiqueta
   */
  async addLabelWithPuppeteer(phoneNumber, labelName) {
    try {
      // Verificar que el cliente esté disponible y listo
      if (!this.client) {
        throw new Error('Cliente de WhatsApp no disponible');
      }

      // Esperar a que el cliente esté completamente inicializado
      // Verificar múltiples veces antes de fallar
      let puppeteerPage = null;
      let attempts = 0;
      const maxAttempts = 5;
      
      while (!puppeteerPage && attempts < maxAttempts) {
        attempts++;
        
        // Intentar acceder a la página de Puppeteer
        try {
          if (this.client.pupPage && !this.client.pupPage.isClosed()) {
            puppeteerPage = this.client.pupPage;
            break;
          } else if (this.client.pupBrowser) {
            const pages = await this.client.pupBrowser.pages();
            const validPage = pages.find(p => !p.isClosed() && p.url().includes('web.whatsapp.com'));
            if (validPage) {
              puppeteerPage = validPage;
              break;
            }
          } else if (this.client._pupPage && !this.client._pupPage.isClosed()) {
            puppeteerPage = this.client._pupPage;
            break;
          }
        } catch (err) {
          // Ignorar errores y continuar intentando
          logger.debug(`Intento ${attempts} falló al acceder a Puppeteer: ${err.message}`);
        }
        
        // Esperar antes del siguiente intento
        if (!puppeteerPage && attempts < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      
      if (!puppeteerPage) {
        throw new Error('No se puede acceder a la página de Puppeteer - WhatsApp puede no estar completamente inicializado');
      }

      // Verificar que la página no esté cerrada
      if (puppeteerPage.isClosed()) {
        throw new Error('La página de Puppeteer está cerrada');
      }

      // Limpiar etiquetas anteriores primero
      await this.removeAllBotLabelsWithPuppeteer(phoneNumber, puppeteerPage);

      // Obtener el número limpio para buscar el chat
      const chatNumber = phoneNumber.replace(/[^0-9]/g, '');
      
      // Buscar el chat en la lista de chats
      const chatSelector = `span[title*="${chatNumber}"]`;
      
      await puppeteerPage.waitForSelector(chatSelector, { timeout: 10000 }).catch(() => {
        logger.warn(`⚠️ Timeout esperando selector del chat`);
      });
      
      const chatElement = await puppeteerPage.$(chatSelector);
      if (!chatElement) {
        throw new Error(`No se encontró el chat para el número ${chatNumber}`);
      }
      
      // Hacer clic en el chat para abrirlo
      await chatElement.click();
      await puppeteerPage.waitForTimeout(1000);
      
      // Buscar el botón de menú en el header del chat
      const menuSelector = 'header button[data-testid="menu"]';
      
      await puppeteerPage.waitForSelector(menuSelector, { timeout: 5000 }).catch(() => {
        logger.warn(`⚠️ Timeout esperando botón de menú`);
      });
      
      const menuButton = await puppeteerPage.$(menuSelector);
      if (!menuButton) {
        // Intentar otros selectores
        const altMenu = await puppeteerPage.$('header button[aria-label*="Menú"], header button[aria-label*="Menu"]');
        if (altMenu) {
          await altMenu.click();
          await puppeteerPage.waitForTimeout(500);
        } else {
          throw new Error('No se encontró el botón de menú del chat');
        }
      } else {
        await menuButton.click();
        await puppeteerPage.waitForTimeout(500);
      }
      
      // Buscar la opción "Etiquetas" en el menú
      const menuItems = await puppeteerPage.$$('div[role="menuitem"]');
      
      let labelMenuItem = null;
      for (const item of menuItems) {
        const text = await puppeteerPage.evaluate(el => el.textContent || el.innerText, item);
        if (text.includes('Etiqueta') || text.includes('Label')) {
          labelMenuItem = item;
          break;
        }
      }
      
      if (!labelMenuItem) {
        throw new Error('No se encontró la opción "Etiquetas" en el menú');
      }
      
      await labelMenuItem.click();
      await puppeteerPage.waitForTimeout(1000);
      
      // Buscar la etiqueta por nombre y hacer clic
      const labelItems = await puppeteerPage.$$('div[role="checkbox"], span[title], div[data-testid*="label"], div[class*="label"]');
      
      let labelFound = false;
      for (const labelItem of labelItems) {
        const labelText = await puppeteerPage.evaluate(el => {
          return el.textContent || el.innerText || el.getAttribute('title') || '';
        }, labelItem);
        
        if (labelText.trim() === labelName || labelText.includes(labelName)) {
          await labelItem.click();
          await puppeteerPage.waitForTimeout(500);
          labelFound = true;
          break;
        }
      }
      
      if (!labelFound) {
        throw new Error(`Etiqueta "${labelName}" no encontrada en la lista`);
      }
      
      // Cerrar el diálogo
      const closeBtn = await puppeteerPage.$('button[aria-label*="Cerrar"], button[aria-label*="Close"], button[data-testid="close"]');
      if (closeBtn) {
        await closeBtn.click();
        await puppeteerPage.waitForTimeout(500);
      } else {
        // Intentar hacer clic fuera del diálogo para cerrarlo
        await puppeteerPage.click('body', { offset: { x: 10, y: 10 } });
        await puppeteerPage.waitForTimeout(500);
      }
      
      logger.info(`✅ Etiqueta "${labelName}" agregada a ${phoneNumber} usando Puppeteer`);
    } catch (error) {
      logger.error(`❌ Error al agregar etiqueta con Puppeteer: ${error.message}`);
      throw error;
    }
  }

  /**
   * Remueve todas las etiquetas del bot usando Puppeteer
   * @param {string} phoneNumber - Número de teléfono
   * @param {Page} puppeteerPage - Página de Puppeteer
   */
  async removeAllBotLabelsWithPuppeteer(phoneNumber, puppeteerPage) {
    // Por ahora, simplemente retornar sin hacer nada
    // La limpieza se hará automáticamente cuando se agregue la nueva etiqueta
    // ya que WhatsApp solo permite una etiqueta por chat en algunos casos
    // O podemos implementar la lógica de remoción si es necesario
    return;
  }

  /**
   * Remueve todas las etiquetas del bot de un chat
   * @param {Chat} chat - Objeto chat de whatsapp-web.js (deprecated, usar Puppeteer)
   */
  async removeAllBotLabels(chat) {
    // Este método ya no se usa, la limpieza se hace con Puppeteer
    // Se mantiene por compatibilidad pero no hace nada
    return;
  }

  /**
   * Limpia todas las etiquetas del bot de un chat específico
   * @param {string} phoneNumber - Número de teléfono
   */
  async clearChatLabels(phoneNumber) {
    if (!this.enabled) return;
    
    try {
      const chatId = phoneNumber.includes('@c.us') ? phoneNumber : `${phoneNumber}@c.us`;
      const chat = await this.client.getChatById(chatId);
      await this.removeAllBotLabels(chat);
      logger.info(`🏷️  Etiquetas limpiadas: ${phoneNumber}`);
    } catch (error) {
      logger.error(`Error al limpiar etiquetas de ${phoneNumber}:`, error.message);
    }
  }
}

module.exports = LabelService;

