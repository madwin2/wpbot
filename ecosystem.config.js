/**
 * Configuración de PM2 para el bot de WhatsApp
 * Modo fork (no cluster) porque WhatsApp Web.js no soporta cluster
 */

module.exports = {
  apps: [{
    name: 'whatsapp-bot',
    script: 'src/index.js',
    instances: 1,
    exec_mode: 'fork', // Fork mode (no cluster) para WhatsApp Web.js
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production',
      ENABLE_WEB_SERVER: 'true'
    },
    error_file: './logs/pm2-error.log',
    out_file: './logs/pm2-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    merge_logs: true,
    autorestart: true,
    max_restarts: 10,
    min_uptime: '10s',
    restart_delay: 5000,
    // Variables de entorno adicionales se cargan desde .env
    // PM2 no carga .env automáticamente, usar dotenv en el código
  }]
};








