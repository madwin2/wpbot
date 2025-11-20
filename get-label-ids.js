/**
 * Script para obtener IDs de etiquetas de WhatsApp
 * 
 * Este script se conecta a WhatsApp y muestra todas las etiquetas
 * disponibles con sus IDs únicos.
 * 
 * Uso: node get-label-ids.js
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const path = require('path');

console.log('🔍 Iniciando script para obtener IDs de etiquetas...\n');

// Cliente con sesión separada para no interferir con el bot
const client = new Client({
  authStrategy: new LocalAuth({
    dataPath: path.resolve(process.cwd(), '.wwebjs_auth'),
    clientId: 'label-checker'  // Sesión diferente al bot principal
  }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu'
    ]
  }
});

// Mostrar QR para escanear
client.on('qr', (qr) => {
  console.log('📱 Escanea este QR con WhatsApp:\n');
  qrcode.generate(qr, { small: true });
  console.log('\n');
});

// Cuando esté listo, obtener labels
client.on('ready', async () => {
  console.log('\n✅ Cliente listo!\n');
  console.log('📋 Obteniendo etiquetas...\n');
  
  try {
    let labels = [];
    
    // Método 1: Intentar con client.getLabels() si está disponible
    if (typeof client.getLabels === 'function') {
      console.log('🔍 Intentando obtener etiquetas con client.getLabels()...\n');
      try {
        labels = await client.getLabels();
        console.log(`✅ Método getLabels() funcionó. Encontradas: ${labels.length} etiquetas\n`);
      } catch (error) {
        console.log(`⚠️  getLabels() falló: ${error.message}`);
        console.log('🔍 Intentando método alternativo con Puppeteer...\n');
      }
    } else {
      console.log('⚠️  client.getLabels() no está disponible en esta versión');
      console.log('🔍 Usando método alternativo con Puppeteer...\n');
    }
    
    // Método 2: Si no funcionó o no hay etiquetas, usar Puppeteer directamente
    if (labels.length === 0) {
      console.log('📱 Accediendo a WhatsApp Web con Puppeteer...\n');
      
      // Obtener la página de Puppeteer
      let puppeteerPage = null;
      if (client.pupPage) {
        puppeteerPage = client.pupPage;
      } else if (client.pupBrowser) {
        const pages = await client.pupBrowser.pages();
        puppeteerPage = pages.find(p => p.url().includes('web.whatsapp.com')) || pages[0];
      } else if (client._pupPage) {
        puppeteerPage = client._pupPage;
      }
      
      if (!puppeteerPage) {
        throw new Error('No se puede acceder a la página de Puppeteer');
      }
      
      console.log('✅ Página de Puppeteer obtenida\n');
      console.log('🔍 Navegando a la sección de etiquetas...\n');
      
      // Primero, intentar hacer clic en el ícono de etiquetas en la barra lateral izquierda
      // El ícono de etiquetas suele estar en la barra lateral
      console.log('🔍 Buscando ícono de etiquetas en la barra lateral...\n');
      
      // Esperar a que la página cargue completamente
      await puppeteerPage.waitForTimeout(2000);
      
      // Intentar múltiples formas de encontrar y hacer clic en el botón de etiquetas
      let labelSectionOpened = false;
      
      // Método 1: Buscar por data-icon="label"
      const labelIcon = await puppeteerPage.$('span[data-icon="label"]');
      if (labelIcon) {
        console.log('✅ Encontrado ícono de etiquetas (data-icon="label")\n');
        const labelButton = await puppeteerPage.evaluateHandle((el) => {
          return el.closest('button') || el.closest('div[role="button"]') || el.closest('div');
        }, labelIcon);
        
        if (labelButton) {
          await labelButton.click();
          await puppeteerPage.waitForTimeout(2000);
          labelSectionOpened = true;
          console.log('✅ Clic en ícono de etiquetas realizado\n');
        }
      }
      
      // Método 2: Si no funcionó, buscar por texto "Etiquetas"
      if (!labelSectionOpened) {
        console.log('🔍 Buscando por texto "Etiquetas"...\n');
        const allClickable = await puppeteerPage.$$('button, div[role="button"], div[tabindex="0"]');
        for (const el of allClickable) {
          const text = await puppeteerPage.evaluate(e => e.textContent || e.innerText || '', el);
          if (text.includes('Etiqueta') || text.includes('Label')) {
            console.log(`✅ Encontrado elemento con texto: "${text}"\n`);
            await el.click();
            await puppeteerPage.waitForTimeout(2000);
            labelSectionOpened = true;
            break;
          }
        }
      }
      
      // Método 3: Intentar navegar directamente a la URL de etiquetas
      if (!labelSectionOpened) {
        console.log('🔍 Intentando navegar directamente a la URL de etiquetas...\n');
        const currentUrl = puppeteerPage.url();
        if (currentUrl.includes('web.whatsapp.com')) {
          await puppeteerPage.goto(currentUrl + '#labels', { waitUntil: 'networkidle0' });
          await puppeteerPage.waitForTimeout(2000);
          labelSectionOpened = true;
        }
      }
      
      // Esperar a que carguen las etiquetas
      await puppeteerPage.waitForTimeout(3000);
      
      // Extraer etiquetas del DOM con múltiples selectores
      console.log('🔍 Extrayendo etiquetas del DOM con múltiples selectores...\n');
      
      labels = await puppeteerPage.evaluate(() => {
        const extractedLabels = [];
        
        // Intentar múltiples selectores
        const selectors = [
          '[data-testid="cell-frame-container"]',
          'div[role="listitem"]',
          'div[data-testid*="label"]',
          'div[class*="label"]',
          'div[aria-label*="etiqueta"]',
          'div[aria-label*="label"]',
          'div[title*="etiqueta"]',
          'div[title*="label"]'
        ];
        
        let allElements = [];
        selectors.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          elements.forEach(el => {
            if (!allElements.includes(el)) {
              allElements.push(el);
            }
          });
        });
        
        console.log(`Total de elementos encontrados: ${allElements.length}`);
        
        allElements.forEach((el, index) => {
          // Buscar nombre en múltiples lugares
          const nameSelectors = [
            'span[title]',
            'div[title]',
            'span[aria-label]',
            'div[aria-label]',
            '.selectable-text',
            '[data-testid="cell-frame-title"]'
          ];
          
          let name = '';
          for (const selector of nameSelectors) {
            const nameEl = el.querySelector(selector);
            if (nameEl) {
              name = (nameEl.getAttribute('title') || 
                      nameEl.getAttribute('aria-label') || 
                      nameEl.textContent || '').trim();
              if (name) break;
            }
          }
          
          // Si no encontramos nombre, intentar con el texto del elemento
          if (!name) {
            name = (el.textContent || el.innerText || '').trim();
            // Limpiar el nombre (remover números de elementos, etc.)
            name = name.replace(/\d+\s*(elemento|chat|chats)/gi, '').trim();
          }
          
          // Buscar el ID en los atributos data o en el href
          let id = '';
          
          // Buscar en data-id
          if (el.getAttribute('data-id')) {
            id = el.getAttribute('data-id');
          }
          
          // Buscar en href de enlaces
          const linkEl = el.querySelector('a[href*="label"]');
          if (linkEl) {
            const href = linkEl.getAttribute('href') || '';
            const match = href.match(/label[\/#]([^\/\s]+)/);
            if (match) {
              id = match[1];
            }
          }
          
          // Buscar en data-testid
          const testId = el.getAttribute('data-testid') || '';
          if (testId.includes('label')) {
            const match = testId.match(/label[_-]?(\d+)/);
            if (match) {
              id = match[1] + '@s.whatsapp.net';
            }
          }
          
          // Buscar color
          const colorEl = el.querySelector('div[style*="background"], span[style*="background"], div[class*="color"]');
          let color = '';
          if (colorEl) {
            const style = colorEl.getAttribute('style') || '';
            const colorMatch = style.match(/background[^:]*:\s*([^;]+)/);
            if (colorMatch) {
              color = colorMatch[1].trim();
            }
          }
          
          // Buscar cantidad de chats
          const countText = el.textContent || el.innerText || '';
          const countMatch = countText.match(/(\d+)\s*(elemento|chat|chats)/i);
          const count = countMatch ? countMatch[1] : '';
          
          // Solo agregar si tiene nombre y no es un elemento vacío
          if (name && name.length > 0 && name.length < 100) {
            // Filtrar nombres que parecen ser números de elementos
            if (!/^\d+\s*(elemento|chat|chats)/i.test(name)) {
              extractedLabels.push({
                name: name,
                id: id || `label_${index + 1}`,
                color: color,
                count: count
              });
            }
          }
        });
        
        return extractedLabels;
      });
      
      console.log(`✅ Extraídas ${labels.length} etiquetas del DOM\n`);
      
      // Si aún no encontramos etiquetas, mostrar información de debug
      if (labels.length === 0) {
        console.log('⚠️  No se encontraron etiquetas. Información de debug:\n');
        const debugInfo = await puppeteerPage.evaluate(() => {
          // Buscar todos los elementos que podrían ser etiquetas
          const possibleLabels = [];
          const allDivs = document.querySelectorAll('div');
          
          allDivs.forEach((div, index) => {
            const text = (div.textContent || div.innerText || '').trim();
            const hasLabelText = text.includes('etiqueta') || text.includes('label') || 
                               text.match(/^\d+\s*(elemento|chat)/i);
            const hasLabelAttr = div.getAttribute('class')?.includes('label') ||
                               div.getAttribute('id')?.includes('label') ||
                               div.getAttribute('data-testid')?.includes('label');
            
            if (hasLabelText || hasLabelAttr) {
              possibleLabels.push({
                index: index,
                text: text.substring(0, 50),
                class: div.getAttribute('class')?.substring(0, 50) || '',
                id: div.getAttribute('id') || '',
                dataTestId: div.getAttribute('data-testid') || ''
              });
            }
          });
          
          return {
            url: window.location.href,
            title: document.title,
            totalDivs: allDivs.length,
            elementsWithLabel: document.querySelectorAll('[class*="label"], [id*="label"], [data-testid*="label"]').length,
            sidebarButtons: document.querySelectorAll('button, div[role="button"]').length,
            possibleLabels: possibleLabels.slice(0, 20) // Primeros 20
          };
        });
        
        console.log('   URL actual:', debugInfo.url);
        console.log('   Título:', debugInfo.title);
        console.log('   Total de divs:', debugInfo.totalDivs);
        console.log('   Elementos con "label" en atributos:', debugInfo.elementsWithLabel);
        console.log('   Botones en sidebar:', debugInfo.sidebarButtons);
        
        if (debugInfo.possibleLabels.length > 0) {
          console.log('\n   📋 Elementos que podrían ser etiquetas:');
          debugInfo.possibleLabels.forEach((item, idx) => {
            console.log(`      ${idx + 1}. Texto: "${item.text}"`);
            console.log(`         Class: ${item.class || 'N/A'}`);
            console.log(`         ID: ${item.id || 'N/A'}`);
            console.log(`         data-testid: ${item.dataTestId || 'N/A'}`);
          });
        }
        
        console.log('\n');
        
        // Intentar método alternativo: buscar en el almacenamiento local o en la API interna
        console.log('🔍 Intentando método alternativo: buscar en el estado interno de WhatsApp...\n');
        try {
          // Esperar un poco más para que WhatsApp cargue completamente
          await puppeteerPage.waitForTimeout(3000);
          
          const internalLabels = await puppeteerPage.evaluate(() => {
            const foundLabels = [];
            
            // Método 1: Intentar acceder a window.Store.Label
            try {
              if (window.Store) {
                console.log('Store disponible. Propiedades:', Object.keys(window.Store).slice(0, 10));
                
                if (window.Store.Label) {
                  const labelStore = window.Store.Label;
                  console.log('Label store encontrado. Tipo:', typeof labelStore);
                  console.log('Label store propiedades:', Object.keys(labelStore).slice(0, 10));
                  
                  // Intentar diferentes formas de acceder a las etiquetas
                  if (labelStore.models) {
                    console.log('Usando labelStore.models. Total:', labelStore.models.length);
                    labelStore.models.forEach(label => {
                      foundLabels.push({
                        name: label.name || '',
                        id: label.id || ''
                      });
                    });
                  } else if (labelStore.all) {
                    const allLabels = labelStore.all();
                    console.log('Usando labelStore.all(). Total:', allLabels.length);
                    allLabels.forEach(label => {
                      foundLabels.push({
                        name: label.name || '',
                        id: label.id || ''
                      });
                    });
                  } else if (labelStore._models) {
                    console.log('Usando labelStore._models. Total:', labelStore._models.length);
                    labelStore._models.forEach(label => {
                      foundLabels.push({
                        name: label.name || '',
                        id: label.id || ''
                      });
                    });
                  } else {
                    // Intentar acceder directamente como array
                    if (Array.isArray(labelStore)) {
                      console.log('LabelStore es un array. Total:', labelStore.length);
                      labelStore.forEach(label => {
                        foundLabels.push({
                          name: label.name || '',
                          id: label.id || ''
                        });
                      });
                    }
                  }
                } else {
                  console.log('Store.Label no encontrado. Buscando alternativas...');
                  // Buscar cualquier cosa relacionada con labels
                  Object.keys(window.Store).forEach(key => {
                    if (key.toLowerCase().includes('label')) {
                      console.log('Encontrado Store.' + key);
                    }
                  });
                }
              } else {
                console.log('window.Store no está disponible');
              }
            } catch (e) {
              console.log('Error accediendo a Store.Label:', e.message);
            }
            
            // Método 2: Buscar en window.Store.Chat si las etiquetas están asociadas a chats
            try {
              if (window.Store && window.Store.Chat) {
                const chats = window.Store.Chat.models || [];
                const labelMap = new Map();
                
                chats.forEach(chat => {
                  if (chat.labels && chat.labels.length > 0) {
                    chat.labels.forEach(label => {
                      if (!labelMap.has(label.id)) {
                        labelMap.set(label.id, {
                          name: label.name || '',
                          id: label.id || ''
                        });
                      }
                    });
                  }
                });
                
                labelMap.forEach(label => {
                  foundLabels.push(label);
                });
              }
            } catch (e) {
              console.log('Error accediendo a Store.Chat:', e.message);
            }
            
            // Método 3: Buscar en el objeto global de WhatsApp
            try {
              if (window.WWebJS) {
                // whatsapp-web.js expone algunas cosas aquí
                console.log('WWebJS encontrado');
              }
            } catch (e) {
              console.log('Error accediendo a WWebJS:', e.message);
            }
            
            // Método 4: Buscar en localStorage o sessionStorage
            try {
              const stored = localStorage.getItem('labels') || sessionStorage.getItem('labels');
              if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed)) {
                  parsed.forEach(label => {
                    foundLabels.push({
                      name: label.name || '',
                      id: label.id || ''
                    });
                  });
                }
              }
            } catch (e) {
              console.log('Error accediendo a storage:', e.message);
            }
            
            // Método 5: Buscar en el DOM de manera más agresiva
            try {
              const allElements = document.querySelectorAll('*');
              allElements.forEach(el => {
                const text = (el.textContent || '').trim();
                // Buscar elementos que parecen ser etiquetas (tienen un número seguido de "elemento" o "chat")
                if (text.match(/^\w+.*\d+\s*(elemento|chat|chats)/i)) {
                  const nameMatch = text.match(/^([^\d]+)/);
                  if (nameMatch) {
                    const name = nameMatch[1].trim();
                    // Verificar que no sea solo un número
                    if (name.length > 0 && !/^\d+$/.test(name)) {
                      // Buscar ID en atributos cercanos
                      let id = '';
                      const parent = el.closest('[data-id], [id]');
                      if (parent) {
                        id = parent.getAttribute('data-id') || parent.getAttribute('id') || '';
                      }
                      
                      // Evitar duplicados
                      if (!foundLabels.find(l => l.name === name)) {
                        foundLabels.push({
                          name: name,
                          id: id || `label_${foundLabels.length + 1}`
                        });
                      }
                    }
                  }
                }
              });
            } catch (e) {
              console.log('Error buscando en DOM:', e.message);
            }
            
            return foundLabels;
          });
          
          if (internalLabels.length > 0) {
            console.log(`✅ Encontradas ${internalLabels.length} etiquetas en el estado interno!\n`);
            labels = internalLabels;
          } else {
            console.log('   ⚠️  No se encontraron etiquetas en el estado interno');
            console.log('   💡 Intentando método de inspección manual del DOM...\n');
            
            // Último intento: hacer screenshot y mostrar estructura del DOM
            const domStructure = await puppeteerPage.evaluate(() => {
              const structure = {
                mainContent: null,
                sidebar: null,
                labelsSection: null
              };
              
              // Buscar el contenido principal
              const main = document.querySelector('main, [role="main"], #app, #main');
              if (main) {
                structure.mainContent = {
                  tag: main.tagName,
                  class: main.className,
                  id: main.id,
                  children: main.children.length,
                  text: (main.textContent || '').substring(0, 200)
                };
              }
              
              // Buscar sidebar
              const sidebar = document.querySelector('[role="complementary"], aside, [data-testid="sidebar"]');
              if (sidebar) {
                structure.sidebar = {
                  tag: sidebar.tagName,
                  class: sidebar.className,
                  children: sidebar.children.length
                };
              }
              
              // Buscar sección de etiquetas específicamente
              const labelsDiv = Array.from(document.querySelectorAll('div')).find(div => {
                const text = (div.textContent || '').toLowerCase();
                return text.includes('etiqueta') || text.includes('label');
              });
              
              if (labelsDiv) {
                structure.labelsSection = {
                  tag: labelsDiv.tagName,
                  class: labelsDiv.className,
                  id: labelsDiv.id,
                  children: labelsDiv.children.length,
                  text: (labelsDiv.textContent || '').substring(0, 200)
                };
              }
              
              return structure;
            });
            
            console.log('   📊 Estructura del DOM encontrada:');
            console.log('      Main:', domStructure.mainContent ? 'Sí' : 'No');
            console.log('      Sidebar:', domStructure.sidebar ? 'Sí' : 'No');
            console.log('      Sección de etiquetas:', domStructure.labelsSection ? 'Sí' : 'No');
            if (domStructure.labelsSection) {
              console.log('         Texto:', domStructure.labelsSection.text);
            }
            console.log('\n');
          }
        } catch (error) {
          console.log('   ⚠️  Error al acceder al estado interno:', error.message);
          console.log('   Stack:', error.stack);
        }
      }
    }
    
    // Mostrar resultados
    if (labels.length === 0) {
      console.log('⚠️  No se encontraron etiquetas.');
      console.log('   Verificá que:');
      console.log('   1. Tengas etiquetas creadas en WhatsApp Web');
      console.log('   2. Estés viendo la sección de etiquetas en WhatsApp Web');
      console.log('   3. Las etiquetas estén visibles en la interfaz\n');
    } else {
      console.log('🏷️  ETIQUETAS ENCONTRADAS:\n');
      console.log('═'.repeat(60));
      
      labels.forEach((label, index) => {
        console.log(`\n📌 Etiqueta ${index + 1}:`);
        console.log(`   Nombre: ${label.name}`);
        console.log(`   ID: ${label.id || 'N/A (extraer manualmente del DOM)'}`);
        if (label.color) {
          console.log(`   Color: ${label.color}`);
        }
        if (label.count) {
          console.log(`   Chats: ${label.count}`);
        }
        console.log('─'.repeat(60));
      });
      
      console.log('\n\n💡 IMPORTANTE:');
      console.log('   Si los IDs no se extrajeron correctamente, necesitarás:');
      console.log('   1. Abrir WhatsApp Web en el navegador');
      console.log('   2. Ir a la sección de Etiquetas');
      console.log('   3. Abrir las herramientas de desarrollador (F12)');
      console.log('   4. Inspeccionar una etiqueta y buscar su ID en los atributos data\n');
      
      console.log('📝 Ejemplo de uso en código:');
      const botLabel = labels.find(l => l.name === 'BOT' || l.name.includes('BOT'));
      if (botLabel) {
        console.log(`   const LABEL_BOT_ID = "${botLabel.id}";`);
        console.log(`   await chat.addLabel(LABEL_BOT_ID);\n`);
      } else {
        console.log('   const LABEL_BOT_ID = "ID_DE_ETIQUETA_BOT";');
        console.log('   await chat.addLabel(LABEL_BOT_ID);\n');
      }
    }
    
    // Cerrar
    console.log('✅ Proceso completado!');
    console.log('🛑 Cerrando...\n');
    await client.destroy();
    process.exit(0);
    
  } catch (error) {
    console.error('\n❌ Error al obtener etiquetas:', error.message);
    console.error('   Stack:', error.stack);
    await client.destroy();
    process.exit(1);
  }
});

// Manejo de errores
client.on('auth_failure', (msg) => {
  console.error('\n❌ Error de autenticación:', msg);
  process.exit(1);
});

client.on('disconnected', (reason) => {
  console.log('\n⚠️  Desconectado:', reason);
  process.exit(1);
});

client.on('authenticated', () => {
  console.log('✅ Autenticado correctamente\n');
});

// Manejo de errores no capturados
process.on('unhandledRejection', (error) => {
  console.error('\n❌ Error no manejado:', error);
  client.destroy();
  process.exit(1);
});

// Iniciar
client.initialize();

// Timeout de seguridad (5 minutos)
setTimeout(() => {
  console.log('\n⏱️  Timeout (5 minutos). Cerrando...');
  client.destroy().then(() => {
    process.exit(0);
  }).catch(() => {
    process.exit(0);
  });
}, 5 * 60 * 1000);

// Manejo de señales para cerrar limpiamente
process.on('SIGINT', () => {
  console.log('\n\n⚠️  Interrupción recibida. Cerrando...');
  client.destroy().then(() => {
    process.exit(0);
  }).catch(() => {
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  console.log('\n\n⚠️  Terminación recibida. Cerrando...');
  client.destroy().then(() => {
    process.exit(0);
  }).catch(() => {
    process.exit(0);
  });
});

