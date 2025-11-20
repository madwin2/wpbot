/**
 * Servicio de WhatsApp Web
 * Maneja conexión, mensajes entrantes y salientes
 */

const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const whatsappConfig = require('../config/whatsapp.config');

class WhatsAppService extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.isConnected = false;
    this.messageHandlers = [];
    
    // Crear directorio de media si no existe
    const mediaDir = path.resolve(whatsappConfig.mediaPath);
    if (!fs.existsSync(mediaDir)) {
      fs.mkdirSync(mediaDir, { recursive: true });
    }
  }

  /**
   * Inicializa el cliente de WhatsApp
   */
  async initialize() {
    try {
      logger.info('Inicializando WhatsApp Web...');

      // Asegurar que el directorio de sesión existe
      const fs = require('fs');
      if (!fs.existsSync(whatsappConfig.sessionPath)) {
        fs.mkdirSync(whatsappConfig.sessionPath, { recursive: true });
        logger.info(`Directorio de sesión creado: ${whatsappConfig.sessionPath}`);
      }

      this.client = new Client({
        authStrategy: new LocalAuth({
          dataPath: whatsappConfig.sessionPath,
          clientId: 'whatsapp-bot-alcohn' // ID único para la sesión
        }),
        puppeteer: whatsappConfig.puppeteer,
        // Forzar que no se limpie la sesión
        restartOnAuthFail: false
      });

      // Event: QR Code generado
      this.client.on('qr', (qr) => {
        logger.info('QR Code generado. Escanea con WhatsApp:');
        // Mostrar QR en terminal (útil para desarrollo local)
        if (process.env.NODE_ENV !== 'production') {
          qrcode.generate(qr, { small: false });
        }
        // Emitir evento para que el servidor web lo capture
        this.emit('qr', qr);
      });

      // Event: Autenticación exitosa
      this.client.on('authenticated', () => {
        logger.info('WhatsApp autenticado correctamente');
      });

      // Event: Autenticación fallida
      this.client.on('auth_failure', (msg) => {
        logger.error('Error de autenticación de WhatsApp:', msg);
      });

      // Event: Cliente listo
      this.client.on('ready', () => {
        logger.info('WhatsApp Web está listo!');
        this.isConnected = true;
        
        this.emit('ready');
        
        // Emitir evento de estado
        const eventLogger = require('../utils/eventLogger');
        eventLogger.whatsappStatusChanged('connected', { ready: true });
      });

      // Event: Desconexión
      this.client.on('disconnected', (reason) => {
        logger.warn('WhatsApp desconectado:', reason);
        this.isConnected = false;
        this.emit('disconnected', reason);
        
        // Emitir evento de estado
        const eventLogger = require('../utils/eventLogger');
        eventLogger.whatsappStatusChanged('disconnected', { reason });
        
        // Si la desconexión fue por LOGGED_OUT, la sesión se perdió
        // En ese caso, se generará un nuevo QR automáticamente
        if (reason === 'LOGGED_OUT') {
          logger.warn('⚠️ Sesión de WhatsApp cerrada. Se requerirá escanear QR nuevamente.');
        }
      });
      
      // Event: Cambio de estado de carga
      this.client.on('loading_screen', (percent, message) => {
        logger.info(`Cargando WhatsApp: ${percent}% - ${message}`);
      });

      // Event: Mensajes entrantes
      this.client.on('message', async (message) => {
        await this.handleIncomingMessage(message);
      });

      // Inicializar cliente
      await this.client.initialize();
      
      return true;
    } catch (error) {
      logger.error('Error al inicializar WhatsApp:', error);
      throw error;
    }
  }

  /**
   * Maneja mensajes entrantes
   */
  async handleIncomingMessage(message) {
    try {
      // Ignorar mensajes propios
      if (message.fromMe) {
        return;
      }

      // Ignorar mensajes de grupos
      const chat = await message.getChat();
      if (chat.isGroup) {
        return;
      }

      // Extraer información del mensaje
      const messageData = {
        id: message.id._serialized,
        from: message.from,
        text: message.body || '',
        type: message.type,
        timestamp: new Date(message.timestamp * 1000).toISOString(),
        hasMedia: message.hasMedia,
        media: null
      };

      // Log detallado para mensajes con media
      if (message.hasMedia) {
        logger.info(`📎 Mensaje con media recibido:`, {
          type: message.type,
          from: message.from,
          hasBody: !!message.body,
          bodyLength: message.body?.length || 0
        });
      }

      // Si tiene media, descargarla
      if (message.hasMedia) {
        try {
          logger.info(`⬇️ Descargando media (tipo: ${message.type})...`);
          const media = await message.downloadMedia();
          messageData.media = media;
          logger.info(`✅ Media descargado:`, {
            mimetype: media?.mimetype,
            filename: media?.filename,
            hasData: !!media?.data,
            dataLength: media?.data?.length || 0
          });
        } catch (error) {
          logger.error('❌ Error al descargar media:', error);
        }
      }

      // Notificar a los handlers registrados
      for (const handler of this.messageHandlers) {
        try {
          await handler(messageData);
        } catch (error) {
          logger.error('Error en handler de mensaje:', error);
        }
      }
    } catch (error) {
      logger.error('Error al manejar mensaje entrante:', error);
    }
  }

  /**
   * Registra un handler para mensajes entrantes
   */
  onMessage(handler) {
    this.messageHandlers.push(handler);
  }

  /**
   * Envía un mensaje de texto
   */
  async sendMessage(number, text) {
    try {
      if (!this.isConnected) {
        throw new Error('WhatsApp no está conectado');
      }

      const chatId = number.includes('@c.us') ? number : `${number}@c.us`;
      
      await this.client.sendMessage(chatId, text);
      
      logger.info(`Mensaje enviado a ${number}`);
      return true;
    } catch (error) {
      logger.error(`Error al enviar mensaje a ${number}:`, error);
      throw error;
    }
  }

  /**
   * Simula "escribiendo..." antes de enviar
   */
  async sendTyping(number, duration = 3000) {
    try {
      if (!this.isConnected) {
        return;
      }

      const chatId = number.includes('@c.us') ? number : `${number}@c.us`;
      const chat = await this.client.getChatById(chatId);
      
      await chat.sendStateTyping();
      
      // Esperar un tiempo antes de enviar
      await new Promise(resolve => setTimeout(resolve, duration));
      
      await chat.clearState();
    } catch (error) {
      logger.error('Error al simular typing:', error);
      // No lanzar error, es solo visual
    }
  }

  /**
   * Descarga media de un mensaje
   */
  async downloadMedia(messageData, savePath = null) {
    try {
      if (!messageData.media) {
        return null;
      }

      const media = MessageMedia.fromData(messageData.media);
      
      if (savePath) {
        const buffer = Buffer.from(media.data, 'base64');
        const fullPath = path.resolve(savePath);
        const dir = path.dirname(fullPath);
        
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        
        fs.writeFileSync(fullPath, buffer);
        return fullPath;
      }

      return media;
    } catch (error) {
      logger.error('Error al descargar media:', error);
      return null;
    }
  }

  /**
   * Envía una imagen
   */
  async sendImage(number, imagePath, caption = '') {
    try {
      if (!this.isConnected) {
        throw new Error('WhatsApp no está conectado');
      }

      const chatId = number.includes('@c.us') ? number : `${number}@c.us`;
      const media = MessageMedia.fromFilePath(imagePath);
      
      await this.client.sendMessage(chatId, media, { caption });
      
      logger.info(`Imagen enviada a ${number}`);
      return true;
    } catch (error) {
      logger.error(`Error al enviar imagen a ${number}:`, error);
      throw error;
    }
  }

  /**
   * Agrega una etiqueta a un chat
   */
  async addLabel(number, labelName) {
    const eventLogger = require('../utils/eventLogger');
    
    // Mapeo de nombres de etiquetas a IDs (como strings)
    const labelIdMap = {
      'BOT': '12',
      'Hacer Muestra': '2',
      'Fin': '14'
    };
    
    try {
      logger.info(`🏷️ Intentando agregar etiqueta "${labelName}" a ${number}`);
      
      if (!this.isConnected) {
        logger.warn(`⚠️ No se puede etiquetar: WhatsApp no está conectado`);
        eventLogger.labelAdded(number, labelName, false, 'WhatsApp no está conectado');
        return false;
      }

      if (!this.client) {
        logger.warn(`⚠️ Cliente de WhatsApp no inicializado`);
        eventLogger.labelAdded(number, labelName, false, 'Cliente no inicializado');
        return false;
      }

      const chatId = number.includes('@c.us') ? number : `${number}@c.us`;
      logger.info(`🔍 Obteniendo chat ${chatId}...`);
      
      try {
        const chat = await this.client.getChatById(chatId);
        logger.info(`✅ Chat obtenido. Verificando métodos disponibles...`);
        logger.info(`  - chat.changeLabels: ${typeof chat.changeLabels}`);
        logger.info(`  - client.getLabels: ${typeof this.client.getLabels}`);
        logger.info(`  - client.createLabel: ${typeof this.client.createLabel}`);
        logger.info(`  - chat.addLabel: ${typeof chat.addLabel}`);
        logger.info(`  - chat.setLabels: ${typeof chat.setLabels}`);
        
        // Método 0: Intentar con changeLabels usando ID como string (PRIMERO)
        const labelId = labelIdMap[labelName];
        if (labelId && chat.changeLabels) {
          try {
            logger.info(`📋 Método 0: Usando chat.changeLabels con ID "${labelId}" como string`);
            await chat.changeLabels([labelId]);
            logger.info(`✅ Etiqueta "${labelName}" (ID: ${labelId}) agregada a ${number} usando changeLabels`);
            eventLogger.labelAdded(number, labelName, true);
            return true;
          } catch (changeError) {
            logger.warn(`⚠️ Método changeLabels falló: ${changeError.message}`);
            logger.warn(`   Stack: ${changeError.stack}`);
            // Continuar con otros métodos
          }
        } else {
          if (!labelId) {
            logger.warn(`⚠️ No se encontró ID para etiqueta "${labelName}" en el mapeo`);
          }
          if (!chat.changeLabels) {
            logger.info(`ℹ️ Método 0 no disponible (chat.changeLabels no existe)`);
          }
        }
        
        // Método 1: Intentar con getLabels() y createLabel() si están disponibles
        if (this.client.getLabels && this.client.createLabel) {
          try {
            logger.info(`📋 Método 1: Usando getLabels/createLabel`);
            const labels = await this.client.getLabels();
            logger.info(`📋 Etiquetas existentes: ${labels.length}`);
            let label = labels.find(l => l.name === labelName);
            
            if (!label) {
              logger.info(`➕ Creando nueva etiqueta: ${labelName}`);
              label = await this.client.createLabel(labelName);
              logger.info(`✅ Etiqueta creada con ID: ${label.id}`);
            } else {
              logger.info(`✅ Etiqueta existente encontrada con ID: ${label.id}`);
            }
            
            if (chat.addLabel) {
              await chat.addLabel(label.id);
              logger.info(`✅ Etiqueta "${labelName}" agregada a ${number} (método getLabels/createLabel)`);
              eventLogger.labelAdded(number, labelName, true);
              return true;
            } else {
              logger.warn(`⚠️ chat.addLabel no está disponible`);
            }
          } catch (labelError) {
            logger.warn(`⚠️ Método getLabels/createLabel falló: ${labelError.message}`);
            logger.warn(`   Stack: ${labelError.stack}`);
          }
        } else {
          logger.info(`ℹ️ Método 1 no disponible (getLabels: ${!!this.client.getLabels}, createLabel: ${!!this.client.createLabel})`);
        }
        
        // Método 2: Intentar con el método directo del chat
        if (chat.addLabel) {
          try {
            logger.info(`📋 Método 2: Usando chat.addLabel directo`);
            // Intentar pasar el nombre directamente
            await chat.addLabel(labelName);
            logger.info(`✅ Etiqueta "${labelName}" agregada a ${number} (método directo)`);
            eventLogger.labelAdded(number, labelName, true);
            return true;
          } catch (directError) {
            logger.warn(`⚠️ Método directo falló: ${directError.message}`);
            logger.warn(`   Stack: ${directError.stack}`);
          }
        } else {
          logger.info(`ℹ️ Método 2 no disponible (chat.addLabel no existe)`);
        }
        
        // Método 3: Usar el método setLabels si está disponible
        if (chat.setLabels) {
          try {
            logger.info(`📋 Método 3: Usando chat.setLabels`);
            const currentLabels = await chat.getLabels ? await chat.getLabels() : [];
            logger.info(`📋 Etiquetas actuales del chat: ${currentLabels.length}`);
            const labelIds = currentLabels.map(l => l.id || l);
            // Agregar nueva etiqueta (asumiendo que se crea automáticamente)
            await chat.setLabels([...labelIds, labelName]);
            logger.info(`✅ Etiqueta "${labelName}" agregada a ${number} (método setLabels)`);
            eventLogger.labelAdded(number, labelName, true);
            return true;
          } catch (setError) {
            logger.warn(`⚠️ Método setLabels falló: ${setError.message}`);
            logger.warn(`   Stack: ${setError.stack}`);
          }
        } else {
          logger.info(`ℹ️ Método 3 no disponible (chat.setLabels no existe)`);
        }
        
        // Método 4: Usar Puppeteer directamente para interactuar con el DOM de WhatsApp Web
        // WhatsApp Web SÍ soporta etiquetas, pero whatsapp-web.js puede no tener los métodos expuestos
        try {
          logger.info(`📋 Método 4: Usando Puppeteer directamente para agregar etiqueta`);
          
          // Acceder a la página de Puppeteer desde el cliente
          // whatsapp-web.js expone la página como client.pupPage o podemos obtenerla del browser
          let puppeteerPage = null;
          
          // Intentar diferentes formas de acceder a la página
          logger.info(`🔍 Intentando acceder a la página de Puppeteer...`);
          logger.info(`  - client.pupPage: ${!!this.client.pupPage}`);
          logger.info(`  - client.pupBrowser: ${!!this.client.pupBrowser}`);
          logger.info(`  - client._pupPage: ${!!this.client._pupPage}`);
          
          if (this.client.pupPage) {
            puppeteerPage = this.client.pupPage;
            logger.info(`✅ Usando client.pupPage`);
          } else if (this.client.pupBrowser) {
            const pages = await this.client.pupBrowser.pages();
            logger.info(`📄 Páginas encontradas: ${pages.length}`);
            puppeteerPage = pages.find(p => p.url().includes('web.whatsapp.com')) || pages[0];
            if (puppeteerPage) {
              logger.info(`✅ Página encontrada: ${puppeteerPage.url()}`);
            }
          } else if (this.client._pupPage) {
            puppeteerPage = this.client._pupPage;
            logger.info(`✅ Usando client._pupPage`);
          }
          
          if (!puppeteerPage) {
            logger.error(`❌ No se puede acceder a la página de Puppeteer - todos los métodos fallaron`);
            throw new Error('No se puede acceder a la página de Puppeteer');
          }
          
          logger.info(`✅ Página de Puppeteer obtenida: ${puppeteerPage.url()}`);
          
          // Obtener el chat usando el método de whatsapp-web.js
          const chat = await this.client.getChatById(chatId);
          
          // Usar Puppeteer para interactuar con el DOM paso a paso
          // Primero, buscar y hacer clic en el chat
          const chatNumber = number.replace(/[^0-9]/g, '');
          
          // Buscar el chat en la lista de chats
          const chatSelector = `span[title*="${chatNumber}"]`;
          logger.info(`🔍 Buscando chat con selector: ${chatSelector}`);
          
          await puppeteerPage.waitForSelector(chatSelector, { timeout: 10000 }).catch(() => {
            logger.warn(`⚠️ Timeout esperando selector del chat`);
          });
          
          const chatElement = await puppeteerPage.$(chatSelector);
          if (!chatElement) {
            logger.error(`❌ No se encontró el chat para el número ${chatNumber}`);
            // Intentar buscar de otra forma
            const allChats = await puppeteerPage.$$('[data-testid="cell-frame-container"]');
            logger.info(`📋 Total de chats encontrados: ${allChats.length}`);
            throw new Error(`No se encontró el chat para el número ${chatNumber}`);
          }
          
          logger.info(`✅ Chat encontrado, haciendo clic...`);
          // Hacer clic en el chat para abrirlo
          await chatElement.click();
          await puppeteerPage.waitForTimeout(1000);
          logger.info(`✅ Chat abierto`);
          
          // Buscar el botón de menú en el header del chat
          const menuSelector = 'header button[data-testid="menu"]';
          logger.info(`🔍 Buscando botón de menú con selector: ${menuSelector}`);
          
          await puppeteerPage.waitForSelector(menuSelector, { timeout: 5000 }).catch(() => {
            logger.warn(`⚠️ Timeout esperando botón de menú`);
          });
          
          const menuButton = await puppeteerPage.$(menuSelector);
          if (!menuButton) {
            logger.error(`❌ No se encontró el botón de menú del chat`);
            // Intentar otros selectores
            const altMenu = await puppeteerPage.$('header button[aria-label*="Menú"], header button[aria-label*="Menu"]');
            if (altMenu) {
              logger.info(`✅ Botón de menú encontrado con selector alternativo`);
              await altMenu.click();
              await puppeteerPage.waitForTimeout(500);
            } else {
              throw new Error('No se encontró el botón de menú del chat');
            }
          } else {
            logger.info(`✅ Botón de menú encontrado, haciendo clic...`);
            await menuButton.click();
            await puppeteerPage.waitForTimeout(500);
            logger.info(`✅ Menú abierto`);
          }
          
          // Buscar la opción "Etiquetas" en el menú
          logger.info(`🔍 Buscando opción "Etiquetas" en el menú...`);
          const menuItems = await puppeteerPage.$$('div[role="menuitem"]');
          logger.info(`📋 Elementos del menú encontrados: ${menuItems.length}`);
          
          let labelMenuItem = null;
          const menuTexts = [];
          
          for (const item of menuItems) {
            const text = await puppeteerPage.evaluate(el => el.textContent || el.innerText, item);
            menuTexts.push(text);
            logger.info(`  - Opción del menú: "${text}"`);
            if (text.includes('Etiqueta') || text.includes('Label')) {
              labelMenuItem = item;
              logger.info(`✅ Opción "Etiquetas" encontrada`);
              break;
            }
          }
          
          if (!labelMenuItem) {
            logger.error(`❌ No se encontró la opción "Etiquetas" en el menú. Opciones disponibles: ${menuTexts.join(', ')}`);
            throw new Error(`No se encontró la opción "Etiquetas" en el menú. Opciones: ${menuTexts.join(', ')}`);
          }
          
          logger.info(`✅ Haciendo clic en "Etiquetas"...`);
          await labelMenuItem.click();
          await puppeteerPage.waitForTimeout(1000);
          logger.info(`✅ Diálogo de etiquetas abierto`);
          
          // Buscar la etiqueta por nombre y hacer clic
          logger.info(`🔍 Buscando etiqueta "${labelName}" en la lista...`);
          const labelItems = await puppeteerPage.$$('div[role="checkbox"], span[title], div[data-testid*="label"], div[class*="label"]');
          logger.info(`📋 Elementos de etiquetas encontrados: ${labelItems.length}`);
          
          let labelFound = false;
          const labelTexts = [];
          
          for (const labelItem of labelItems) {
            const labelText = await puppeteerPage.evaluate(el => {
              return el.textContent || el.innerText || el.getAttribute('title') || '';
            }, labelItem);
            
            labelTexts.push(labelText);
            logger.info(`  - Etiqueta encontrada: "${labelText}"`);
            
            if (labelText.trim() === labelName || labelText.includes(labelName)) {
              logger.info(`✅ Etiqueta "${labelName}" encontrada, haciendo clic...`);
              await labelItem.click();
              await puppeteerPage.waitForTimeout(500);
              labelFound = true;
              logger.info(`✅ Etiqueta "${labelName}" seleccionada`);
              break;
            }
          }
          
          if (labelFound) {
            // Cerrar el diálogo si hay un botón de cerrar
            logger.info(`🔍 Buscando botón para cerrar el diálogo...`);
            const closeBtn = await puppeteerPage.$('button[aria-label*="Cerrar"], button[aria-label*="Close"], button[data-testid="close"], button[aria-label*="X"]');
            if (closeBtn) {
              logger.info(`✅ Botón de cerrar encontrado, cerrando diálogo...`);
              await closeBtn.click();
              await puppeteerPage.waitForTimeout(500);
            } else {
              logger.info(`ℹ️ No se encontró botón de cerrar, intentando hacer clic fuera del diálogo`);
              // Intentar hacer clic fuera del diálogo para cerrarlo
              await puppeteerPage.click('body', { offset: { x: 10, y: 10 } });
              await puppeteerPage.waitForTimeout(500);
            }
            
            logger.info(`✅ Etiqueta "${labelName}" agregada a ${number} usando Puppeteer`);
            eventLogger.labelAdded(number, labelName, true);
            return true;
          } else {
            logger.error(`❌ Etiqueta "${labelName}" no encontrada en la lista. Etiquetas disponibles: ${labelTexts.join(', ')}`);
            throw new Error(`Etiqueta "${labelName}" no encontrada. Disponibles: ${labelTexts.join(', ')}`);
          }
        } catch (puppeteerError) {
          logger.warn(`⚠️ Método Puppeteer falló: ${puppeteerError.message}`);
          logger.debug(`   Stack: ${puppeteerError.stack}`);
        }
        
        // Si todos los métodos fallan, NO retornar true
        // Solo guardar internamente pero indicar que NO se agregó en WhatsApp
        logger.warn(`⚠️ No se pudo agregar etiqueta "${labelName}" en WhatsApp después de intentar todos los métodos`);
        logger.info(`ℹ️ Guardando etiqueta "${labelName}" en sistema interno para ${number} (NO se agregó en WhatsApp)`);
        eventLogger.labelAdded(number, labelName, false, 'Todos los métodos fallaron');
        return false; // Retornar false porque NO se agregó realmente en WhatsApp
      } catch (error) {
        logger.error(`❌ Error al agregar etiqueta "${labelName}" a ${number}:`, error.message);
        logger.error(`   Stack: ${error.stack}`);
        eventLogger.labelAdded(number, labelName, false, error.message);
        return false;
      }
    } catch (error) {
      logger.error(`❌ Error general al etiquetar chat ${number}:`, error.message);
      logger.error(`   Stack: ${error.stack}`);
      eventLogger.labelAdded(number, labelName, false, error.message);
      return false;
    }
  }

  /**
   * Remueve una etiqueta de un chat
   */
  async removeLabel(number, labelName) {
    try {
      if (!this.isConnected) {
        return false;
      }

      const chatId = number.includes('@c.us') ? number : `${number}@c.us`;
      const chat = await this.client.getChatById(chatId);
      
      // Método 1: Intentar con getLabels() si está disponible
      if (this.client.getLabels && chat.removeLabel) {
        try {
          const labels = await this.client.getLabels();
          const label = labels.find(l => l.name === labelName);
          
          if (label) {
            await chat.removeLabel(label.id);
            logger.info(`Etiqueta "${labelName}" removida de ${number}`);
            return true;
          }
        } catch (error) {
          logger.debug(`Error al remover etiqueta con getLabels: ${error.message}`);
        }
      }
      
      // Método 2: Intentar método directo
      if (chat.removeLabel) {
        try {
          await chat.removeLabel(labelName);
          logger.info(`Etiqueta "${labelName}" removida de ${number} (método directo)`);
          return true;
        } catch (error) {
          logger.debug(`Error al remover etiqueta con método directo: ${error.message}`);
        }
      }
      
      // Método alternativo: Desarchivar si estaba archivado
      try {
        const chat = await this.client.getChatById(chatId);
        if (chat.unarchive) {
          await chat.unarchive();
          logger.info(`📦 Chat desarchivado como alternativa a remover etiqueta "${labelName}" de ${number}`);
          return true;
        }
      } catch (unarchiveError) {
        logger.debug(`Método desarchivar falló: ${unarchiveError.message}`);
      }
      
      // Si no se puede remover, no es crítico - solo loguear
      logger.debug(`No se pudo remover etiqueta "${labelName}" de ${number} - continuando`);
      return false;
    } catch (error) {
      logger.debug(`Error al remover etiqueta de ${number}:`, error.message);
      return false;
    }
  }

  /**
   * Verifica si está conectado
   */
  isReady() {
    return this.isConnected;
  }

  /**
   * Cierra la conexión
   */
  async destroy() {
    try {
      if (this.client) {
        await this.client.destroy();
        this.isConnected = false;
        logger.info('WhatsApp desconectado');
      }
    } catch (error) {
      logger.error('Error al cerrar WhatsApp:', error);
    }
  }
}

module.exports = WhatsAppService;

