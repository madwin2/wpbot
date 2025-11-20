/**
 * Configuración de WhatsApp Web.js
 * Adaptado para servidor Hetzner con Chromium
 */

const path = require('path');
const os = require('os');

// Detectar si estamos en servidor Linux (Hetzner) o local
const isLinux = os.platform() === 'linux';
const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  // Ruta donde se guarda la sesión de WhatsApp
  // Usar una ruta absoluta para evitar problemas con cambios de directorio
  sessionPath: path.resolve(process.cwd(), '.wwebjs_auth'),
  
  // Ruta donde se guardan los archivos de media
  mediaPath: path.join(process.cwd(), 'media'),
  
  // Configuración de Puppeteer
  puppeteer: {
    // En producción (Hetzner), usar Chromium del sistema
    // En desarrollo local, usar Chromium de node_modules
    executablePath: isLinux && isProduction 
      ? '/usr/bin/chromium-browser'  // Ruta de Chromium en Hetzner
      : undefined,  // Usar Chromium de node_modules en local
    
    // Modo headless (sin interfaz gráfica) - siempre true en servidor
    headless: true,
    
    // Argumentos para Chromium en servidor Linux
    args: isLinux && isProduction ? [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-breakpad',
      '--disable-client-side-phishing-detection',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-domain-reliability',
      '--disable-features=TranslateUI',
      '--disable-hang-monitor',
      '--disable-ipc-flooding-protection',
      '--disable-notifications',
      '--disable-offer-store-unmasked-wallet-cards',
      '--disable-popup-blocking',
      '--disable-prompt-on-repost',
      '--disable-renderer-backgrounding',
      '--disable-setuid-sandbox',
      '--disable-speech-api',
      '--disable-sync',
      '--hide-scrollbars',
      '--ignore-gpu-blacklist',
      '--metrics-recording-only',
      '--mute-audio',
      '--no-default-browser-check',
      '--no-pings',
      '--no-sandbox',
      '--password-store=basic',
      '--use-gl=swiftshader',
      '--use-mock-keychain'
    ] : [
      // Argumentos mínimos para desarrollo local
      '--no-sandbox',
      '--disable-setuid-sandbox'
    ],
    
    // Timeout para inicialización
    timeout: 60000,
    
    // Ignorar errores de HTTPS
    ignoreHTTPSErrors: true
  }
};
