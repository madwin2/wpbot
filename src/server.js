/**
 * Servidor Express para servir QR code y status
 * Útil para conectar WhatsApp desde el servidor Hetzner
 */

const express = require('express');
const QRCode = require('qrcode');
const logger = require('./utils/logger');
const eventLogger = require('./utils/eventLogger');

class QRServer {
  constructor(whatsappService, conversationManager = null) {
    this.app = express();
    this.whatsappService = whatsappService;
    this.conversationManager = conversationManager;
    this.currentQR = null;
    this.isReady = false;
    this.port = process.env.PORT || 3000;
    
    this.setupRoutes();
  }

  setupRoutes() {
    // Endpoint para obtener QR code como imagen
    this.app.get('/qr', async (req, res) => {
      try {
        if (!this.currentQR) {
          return res.status(404).send(`
            <html>
              <head><title>QR Code - WhatsApp Bot</title></head>
              <body style="font-family: Arial; text-align: center; padding: 50px;">
                <h1>QR Code no disponible</h1>
                <p>Esperando generación de QR code...</p>
                <p><a href="/status">Ver estado</a></p>
              </body>
            </html>
          `);
        }

        // Generar QR code como imagen PNG
        const qrImage = await QRCode.toDataURL(this.currentQR);
        const base64Image = qrImage.split(',')[1];
        const imageBuffer = Buffer.from(base64Image, 'base64');

        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': imageBuffer.length
        });
        res.end(imageBuffer);
      } catch (error) {
        logger.error('Error al generar QR code:', error);
        res.status(500).send('Error al generar QR code');
      }
    });

    // Endpoint para mostrar QR code en HTML
    this.app.get('/qr-page', async (req, res) => {
      try {
        if (!this.currentQR) {
          return res.send(`
            <html>
              <head>
                <title>QR Code - WhatsApp Bot</title>
                <meta http-equiv="refresh" content="5">
                <style>
                  body { font-family: Arial; text-align: center; padding: 50px; }
                  .status { color: #666; margin-top: 20px; }
                </style>
              </head>
              <body>
                <h1>QR Code - WhatsApp Bot</h1>
                <p class="status">Esperando generación de QR code...</p>
                <p>Esta página se actualizará automáticamente cada 5 segundos.</p>
                <p><a href="/status">Ver estado</a></p>
              </body>
            </html>
          `);
        }

        const qrImage = await QRCode.toDataURL(this.currentQR);
        res.send(`
          <html>
            <head>
              <title>QR Code - WhatsApp Bot</title>
              <meta http-equiv="refresh" content="30">
              <style>
                body { font-family: Arial; text-align: center; padding: 50px; }
                img { max-width: 400px; border: 2px solid #ddd; padding: 20px; background: white; }
                .instructions { margin-top: 30px; padding: 20px; background: #f5f5f5; border-radius: 10px; max-width: 500px; margin-left: auto; margin-right: auto; }
                .status { color: green; font-weight: bold; margin-top: 20px; }
              </style>
            </head>
            <body>
              <h1>Escanea este QR code con WhatsApp</h1>
              <img src="${qrImage}" alt="QR Code">
              <div class="instructions">
                <h3>Instrucciones:</h3>
                <ol style="text-align: left;">
                  <li>Abre WhatsApp en tu teléfono</li>
                  <li>Ve a Configuración → Dispositivos vinculados</li>
                  <li>Toca "Vincular un dispositivo"</li>
                  <li>Escanea este código QR</li>
                </ol>
              </div>
              <p class="status">Estado: ${this.isReady ? '✅ Conectado' : '⏳ Esperando conexión...'}</p>
              <p><a href="/status">Ver estado detallado</a></p>
              <p><small>Esta página se actualiza cada 30 segundos</small></p>
            </body>
          </html>
        `);
      } catch (error) {
        logger.error('Error al generar página QR:', error);
        res.status(500).send('Error al generar página QR');
      }
    });

    // Endpoint para verificar estado
    this.app.get('/status', (req, res) => {
      const status = {
        whatsapp: {
          connected: this.whatsappService ? this.whatsappService.isReady() : false,
          hasQR: !!this.currentQR
        },
        server: {
          uptime: process.uptime(),
          memory: process.memoryUsage(),
          nodeVersion: process.version
        },
        timestamp: new Date().toISOString()
      };

      res.json(status);
    });

    // Endpoint para logs en tiempo real (SSE)
    this.app.get('/logs/stream', (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('Access-Control-Allow-Origin', '*');

      // Enviar historial inicial
      const history = eventLogger.getHistory(50);
      history.forEach(log => {
        res.write(`data: ${JSON.stringify(log)}\n\n`);
      });

      // Escuchar nuevos logs
      const logHandler = (logEntry) => {
        res.write(`data: ${JSON.stringify(logEntry)}\n\n`);
      };

      eventLogger.on('log', logHandler);

      // Limpiar cuando el cliente se desconecta
      req.on('close', () => {
        eventLogger.removeListener('log', logHandler);
      });
    });

    // Endpoint para obtener historial de logs
    this.app.get('/logs/history', (req, res) => {
      const limit = parseInt(req.query.limit) || 100;
      const type = req.query.type;
      
      let history = eventLogger.getHistory(limit);
      
      if (type) {
        history = history.filter(log => log.type === type);
      }

      res.json(history);
    });

    // Página de logs en tiempo real
    this.app.get('/logs', (req, res) => {
      res.send(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Logs en Tiempo Real - WhatsApp Bot</title>
            <meta charset="UTF-8">
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              body {
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                background: #1e1e1e;
                color: #d4d4d4;
                padding: 20px;
              }
              .header {
                background: #252526;
                padding: 20px;
                border-radius: 8px;
                margin-bottom: 20px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                flex-wrap: wrap;
              }
              h1 {
                color: #4ec9b0;
                margin-bottom: 10px;
              }
              .controls {
                display: flex;
                gap: 10px;
                flex-wrap: wrap;
              }
              button, select {
                padding: 8px 16px;
                background: #0e639c;
                color: white;
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 14px;
              }
              button:hover {
                background: #1177bb;
              }
              button.danger {
                background: #a1260d;
              }
              button.danger:hover {
                background: #c72e1a;
              }
              .stats {
                display: flex;
                gap: 20px;
                margin-top: 10px;
                flex-wrap: wrap;
              }
              .stat {
                background: #2d2d30;
                padding: 10px 15px;
                border-radius: 4px;
                font-size: 12px;
              }
              .stat-label {
                color: #858585;
                font-size: 11px;
              }
              .stat-value {
                color: #4ec9b0;
                font-size: 18px;
                font-weight: bold;
              }
              .logs-container {
                background: #252526;
                border-radius: 8px;
                padding: 20px;
                max-height: calc(100vh - 250px);
                overflow-y: auto;
              }
              .log-entry {
                padding: 12px;
                margin-bottom: 8px;
                border-left: 4px solid #3e3e42;
                background: #1e1e1e;
                border-radius: 4px;
                font-size: 13px;
                transition: all 0.2s;
              }
              .log-entry:hover {
                background: #2a2a2a;
                border-left-color: #0e639c;
              }
              .log-entry.new {
                animation: highlight 1s;
              }
              @keyframes highlight {
                0% { background: #0e639c; }
                100% { background: #1e1e1e; }
              }
              .log-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 6px;
              }
              .log-time {
                color: #858585;
                font-size: 11px;
              }
              .log-type {
                display: inline-block;
                padding: 2px 8px;
                border-radius: 3px;
                font-size: 11px;
                font-weight: bold;
                text-transform: uppercase;
              }
              .log-type.message_received { background: #4ec9b0; color: #1e1e1e; }
              .log-type.message_sent { background: #569cd6; color: #1e1e1e; }
              .log-type.bot_activated { background: #b5cea8; color: #1e1e1e; }
              .log-type.design_received { background: #ce9178; color: #1e1e1e; }
              .log-type.audio_received { background: #dcdcaa; color: #1e1e1e; }
              .log-type.handoff_completed { background: #4fc1ff; color: #1e1e1e; }
              .log-type.conversation_started { background: #9cdcfe; color: #1e1e1e; }
              .log-type.conversation_updated { background: #c586c0; color: #1e1e1e; }
              .log-type.message_ignored { background: #858585; color: #1e1e1e; }
              .log-type.label_added { background: #ffd700; color: #1e1e1e; }
              .log-type.label_removed { background: #ff8c00; color: #1e1e1e; }
              .log-type.error { background: #f48771; color: #1e1e1e; }
              .log-type.whatsapp_status { background: #25D366; color: white; }
              .log-type.openai_tokens { background: #9b59b6; color: white; }
              .log-content {
                margin-top: 6px;
                color: #d4d4d4;
                line-height: 1.5;
              }
              .log-details {
                margin-top: 4px;
                font-size: 11px;
                color: #858585;
                font-family: 'Courier New', monospace;
              }
              .empty-state {
                text-align: center;
                padding: 40px;
                color: #858585;
              }
              .status-indicator {
                display: inline-block;
                width: 10px;
                height: 10px;
                border-radius: 50%;
                margin-right: 6px;
              }
              .status-indicator.connected { background: #4ec9b0; }
              .status-indicator.disconnected { background: #f48771; }
              .status-indicator.connecting { background: #dcdcaa; animation: pulse 1s infinite; }
              @keyframes pulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.5; }
              }
              .filter-active {
                background: #0e639c !important;
              }
            </style>
          </head>
          <body>
            <div class="header">
              <div>
                <h1>📊 Logs en Tiempo Real</h1>
                <div class="stats">
                  <div class="stat">
                    <div class="stat-label">Estado WhatsApp</div>
                    <div class="stat-value">
                      <span class="status-indicator" id="whatsappStatus"></span>
                      <span id="whatsappStatusText">Verificando...</span>
                    </div>
                  </div>
                  <div class="stat">
                    <div class="stat-label">Logs Totales</div>
                    <div class="stat-value" id="totalLogs">0</div>
                  </div>
                  <div class="stat">
                    <div class="stat-label">Última Actualización</div>
                    <div class="stat-value" id="lastUpdate">--</div>
                  </div>
                </div>
              </div>
              <div class="controls">
                    <select id="filterType">
                      <option value="">Todos los tipos</option>
                      <option value="message_received">Mensajes Recibidos</option>
                      <option value="message_sent">Mensajes Enviados</option>
                      <option value="bot_activated">Bot Activado</option>
                      <option value="message_ignored">Mensajes Ignorados</option>
                      <option value="design_received">Diseños Recibidos</option>
                      <option value="audio_received">Audios Recibidos</option>
                      <option value="handoff_completed">Handoff Completado</option>
                      <option value="conversation_started">Conversación Iniciada</option>
                      <option value="label_added">Etiquetas Agregadas</option>
                      <option value="label_removed">Etiquetas Removidas</option>
                      <option value="openai_tokens">Tokens OpenAI</option>
                      <option value="error">Errores</option>
                      <option value="whatsapp_status">Estado WhatsApp</option>
                    </select>
                <button onclick="clearLogs()">Limpiar</button>
                <button onclick="pauseResume()" id="pauseBtn">Pausar</button>
                <a href="/" style="text-decoration: none;"><button>Volver</button></a>
              </div>
            </div>
            <div class="logs-container" id="logsContainer">
              <div class="empty-state">Conectando a los logs...</div>
            </div>

            <script>
              let logs = [];
              let paused = false;
              let eventSource = null;
              let filteredType = '';

              function formatTime(timestamp) {
                const date = new Date(timestamp);
                return date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
              }

              function formatDate(timestamp) {
                const date = new Date(timestamp);
                return date.toLocaleDateString('es-AR') + ' ' + date.toLocaleTimeString('es-AR');
              }

              function getTypeLabel(type) {
                const labels = {
                  'message_received': '📥 Mensaje Recibido',
                  'message_sent': '📤 Mensaje Enviado',
                  'bot_activated': '🤖 Bot Activado',
                  'message_ignored': '🚫 Mensaje Ignorado',
                  'design_received': '🖼️ Diseño Recibido',
                  'audio_received': '🎤 Audio Recibido',
                  'handoff_completed': '✅ Handoff Completado',
                  'conversation_started': '💬 Conversación Iniciada',
                  'conversation_updated': '🔄 Conversación Actualizada',
                  'label_added': '🏷️ Etiqueta Agregada',
                  'label_removed': '🏷️ Etiqueta Removida',
                  'openai_tokens': '🔢 Tokens OpenAI',
                  'error': '❌ Error',
                  'whatsapp_status': '📱 Estado WhatsApp'
                };
                return labels[type] || type;
              }

              function renderLog(log) {
                const logDiv = document.createElement('div');
                logDiv.className = 'log-entry new';
                logDiv.id = 'log-' + log.id;

                const content = log.text || log.message || log.summary || JSON.stringify(log, null, 2);
                const details = log.number ? 'Número: ' + log.number : '';
                const details2 = log.trigger ? 'Trigger: "' + log.trigger + '"' : '';
                const details3 = log.status ? 'Estado: ' + log.status : '';
                const details4 = log.label ? 'Etiqueta: ' + log.label : '';
                const details5 = log.success === false ? '❌ Falló' : (log.success === true ? '✅ Éxito' : '');

                // Detalles especiales para tokens OpenAI
                let tokensDetails = '';
                if (log.type === 'openai_tokens') {
                  tokensDetails = 'Total: ' + (log.totalTokens || 0) + ' | Prompt: ' + (log.promptTokens || 0) + ' | Completion: ' + (log.completionTokens || 0) + ' | Modelo: ' + (log.model || 'N/A');
                }

                const detailsText = tokensDetails || [details, details2, details3, details4, details5].filter(d => d).join(' • ');
                
                logDiv.innerHTML = 
                  '<div class="log-header">' +
                    '<span class="log-time">' + formatTime(log.timestamp) + '</span>' +
                    '<span class="log-type ' + log.type + '">' + getTypeLabel(log.type) + '</span>' +
                  '</div>' +
                  '<div class="log-content">' + content + '</div>' +
                  (detailsText ? '<div class="log-details">' + detailsText + '</div>' : '');

                return logDiv;
              }

              function renderLogs() {
                const container = document.getElementById('logsContainer');
                const filtered = filteredType ? logs.filter(l => l.type === filteredType) : logs;

                if (filtered.length === 0) {
                  container.innerHTML = '<div class="empty-state">No hay logs para mostrar</div>';
                  return;
                }

                container.innerHTML = '';
                filtered.reverse().forEach(log => {
                  container.appendChild(renderLog(log));
                });

                document.getElementById('totalLogs').textContent = logs.length;
                document.getElementById('lastUpdate').textContent = formatTime(new Date());
              }

              function connectLogs() {
                if (eventSource) {
                  eventSource.close();
                }

                eventSource = new EventSource('/logs/stream');

                eventSource.onmessage = (event) => {
                  if (paused) return;

                  const log = JSON.parse(event.data);
                  logs.push(log);
                  
                  // Mantener máximo 500 logs en memoria
                  if (logs.length > 500) {
                    logs.shift();
                  }

                  renderLogs();
                };

                eventSource.onerror = (error) => {
                  console.error('Error en conexión SSE:', error);
                  setTimeout(connectLogs, 3000); // Reintentar en 3 segundos
                };
              }

              function clearLogs() {
                if (confirm('¿Estás seguro de limpiar todos los logs?')) {
                  logs = [];
                  renderLogs();
                }
              }

              function pauseResume() {
                paused = !paused;
                document.getElementById('pauseBtn').textContent = paused ? 'Reanudar' : 'Pausar';
              }

              document.getElementById('filterType').addEventListener('change', (e) => {
                filteredType = e.target.value;
                renderLogs();
              });

              // Verificar estado de WhatsApp periódicamente
              setInterval(async () => {
                try {
                  const response = await fetch('/status');
                  const status = await response.json();
                  const indicator = document.getElementById('whatsappStatus');
                  const text = document.getElementById('whatsappStatusText');
                  
                  if (status.whatsapp.connected) {
                    indicator.className = 'status-indicator connected';
                    text.textContent = 'Conectado';
                  } else {
                    indicator.className = 'status-indicator disconnected';
                    text.textContent = 'Desconectado';
                  }
                } catch (error) {
                  console.error('Error al verificar estado:', error);
                }
              }, 5000);

              // Iniciar conexión
              connectLogs();
            </script>
          </body>
        </html>
      `);
    });

    // Endpoint API para leads
    this.app.get('/api/leads', (req, res) => {
      if (!this.conversationManager) {
        return res.status(503).json({ error: 'Conversation manager no disponible' });
      }
      
      try {
        const leads = this.conversationManager.getLeadSummaries();
        res.json({
          total: leads.length,
          leads
        });
      } catch (error) {
        logger.error('Error al obtener leads:', error);
        res.status(500).json({ error: 'Error al obtener leads' });
      }
    });

    // Dashboard de leads
    this.app.get('/dashboard/leads', (req, res) => {
      res.send(`
        <!DOCTYPE html>
        <html lang="es">
          <head>
            <meta charset="UTF-8" />
            <title>Dashboard de Leads - Alcohn</title>
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #0f0f0f; color: #f0f0f0; padding: 20px; }
              h1 { color: #4ec9b0; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; }
              th, td { padding: 10px; border-bottom: 1px solid #333; text-align: left; }
              th { background: #1e1e1e; }
              tr:nth-child(even) { background: #1a1a1a; }
              .tag { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
              .status-ACTIVE { background: #264653; color: #e9c46a; }
              .status-COMPLETE { background: #2a9d8f; color: #fff; }
              .status-PAUSED { background: #e76f51; color: #fff; }
              .status-ABANDONED { background: #6d6875; color: #fff; }
              .phase-INITAL, .phase-initial { background: #264653; color: #fff; }
              .phase-EDUCATION { background: #2a9d8f; color: #fff; }
              .phase-COLLECTION { background: #e9c46a; color: #000; }
              .phase-COMPLETE { background: #f4a261; color: #000; }
              .small { font-size: 12px; color: #bbb; }
              .metrics { display: flex; gap: 15px; flex-wrap: wrap; }
              .metric { background: #1e1e1e; padding: 15px; border-radius: 8px; min-width: 150px; }
              button { background: #0e639c; color: #fff; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; }
              button:hover { background: #1177bb; }
            </style>
          </head>
          <body>
            <h1>📊 Dashboard de Leads</h1>
            <div style="margin-bottom: 15px;">
              <button onclick="loadLeads()">Actualizar</button>
              <span class="small">Actualiza automáticamente cada 30 segundos</span>
              <a href="/" style="margin-left: 10px; color: #4ec9b0;">Volver</a>
            </div>
            <div class="metrics" id="metrics"></div>
            
            <div style="margin: 20px 0;">
              <button onclick="showSection('all')" id="btn-all" style="background: #0e639c;">Todos</button>
              <button onclick="showSection('noResponse')" id="btn-noResponse" style="background: #555;">Sin Respuesta</button>
              <button onclick="showSection('finished')" id="btn-finished" style="background: #555;">En Fin</button>
            </div>
            
            <div id="section-noResponse" style="display: none;">
              <h2 style="color: #e9c46a;">⚠️ Leads que no respondieron</h2>
              <table>
                <thead>
                  <tr>
                    <th>Teléfono</th>
                    <th>Estado</th>
                    <th>Fase</th>
                    <th>Primer mensaje</th>
                    <th>Último mensaje bot</th>
                    <th>Último mensaje cliente</th>
                    <th>Seguimiento</th>
                  </tr>
                </thead>
                <tbody id="noResponseTable">
                  <tr><td colspan="7" class="small">Cargando...</td></tr>
                </tbody>
              </table>
            </div>
            
            <div id="section-finished" style="display: none;">
              <h2 style="color: #2a9d8f;">✅ Leads en Fin (Muestra/Handoff)</h2>
              <table>
                <thead>
                  <tr>
                    <th>Teléfono</th>
                    <th>Estado</th>
                    <th>Fase</th>
                    <th>Primer mensaje</th>
                    <th>Último mensaje bot</th>
                    <th>Último mensaje cliente</th>
                    <th>Diseño</th>
                  </tr>
                </thead>
                <tbody id="finishedTable">
                  <tr><td colspan="7" class="small">Cargando...</td></tr>
                </tbody>
              </table>
            </div>
            
            <div id="section-all">
              <h2>Todos los Leads</h2>
              <table>
                <thead>
                  <tr>
                    <th>Teléfono</th>
                    <th>Estado</th>
                    <th>Fase</th>
                    <th>Primer mensaje</th>
                    <th>Último mensaje bot</th>
                    <th>Último mensaje cliente</th>
                    <th>Seguimiento</th>
                  </tr>
                </thead>
                <tbody id="leadsTable">
                  <tr><td colspan="7" class="small">Cargando datos...</td></tr>
                </tbody>
              </table>
            </div>

            <script>
              function formatDate(dateString) {
                if (!dateString) return '-';
                const date = new Date(dateString);
                return date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
              }
              
              let currentSection = 'all';
              
              function showSection(section) {
                currentSection = section;
                
                // Ocultar todas las secciones
                document.getElementById('section-all').style.display = 'none';
                document.getElementById('section-noResponse').style.display = 'none';
                document.getElementById('section-finished').style.display = 'none';
                
                // Resetear botones
                document.getElementById('btn-all').style.background = '#555';
                document.getElementById('btn-noResponse').style.background = '#555';
                document.getElementById('btn-finished').style.background = '#555';
                
                // Mostrar sección seleccionada
                if (section === 'all') {
                  document.getElementById('section-all').style.display = 'block';
                  document.getElementById('btn-all').style.background = '#0e639c';
                } else if (section === 'noResponse') {
                  document.getElementById('section-noResponse').style.display = 'block';
                  document.getElementById('btn-noResponse').style.background = '#0e639c';
                } else if (section === 'finished') {
                  document.getElementById('section-finished').style.display = 'block';
                  document.getElementById('btn-finished').style.background = '#0e639c';
                }
                
                loadLeads();
              }
              
              function renderMetrics(leads) {
                const metricsDiv = document.getElementById('metrics');
                const total = leads.length;
                const activos = leads.filter(l => l.status === 'ACTIVE').length;
                const completos = leads.filter(l => l.status === 'COMPLETE').length;
                const pausados = leads.filter(l => l.status === 'PAUSED').length;
                const noResponse = leads.filter(l => l.needsResponse).length;
                const finished = leads.filter(l => l.isFinished).length;
                
                metricsDiv.innerHTML = \`
                  <div class="metric">
                    <div class="small">Total Leads</div>
                    <div style="font-size: 24px;">\${total}</div>
                  </div>
                  <div class="metric">
                    <div class="small">Activos</div>
                    <div style="font-size: 24px;">\${activos}</div>
                  </div>
                  <div class="metric">
                    <div class="small">Sin Respuesta</div>
                    <div style="font-size: 24px; color: #e9c46a;">\${noResponse}</div>
                  </div>
                  <div class="metric">
                    <div class="small">En Fin</div>
                    <div style="font-size: 24px; color: #2a9d8f;">\${finished}</div>
                  </div>
                  <div class="metric">
                    <div class="small">Completos</div>
                    <div style="font-size: 24px;">\${completos}</div>
                  </div>
                  <div class="metric">
                    <div class="small">Pausados</div>
                    <div style="font-size: 24px;">\${pausados}</div>
                  </div>
                \`;
              }
              
              function renderTable(leads, tableId, isFinished = false) {
                const tbody = document.getElementById(tableId);
                
                if (leads.length === 0) {
                  tbody.innerHTML = '<tr><td colspan="7" class="small">No hay leads en esta categoría</td></tr>';
                  return;
                }
                
                tbody.innerHTML = leads.map(lead => \`
                  <tr>
                    <td>\${lead.number}</td>
                    <td><span class="tag status-\${lead.status}">\${lead.status}</span></td>
                    <td><span class="tag phase-\${lead.phase}">\${lead.phase}</span></td>
                    <td class="small">\${formatDate(lead.startTime)}</td>
                    <td class="small">\${formatDate(lead.lastBotMessageTime)}</td>
                    <td>
                      <div class="small">\${formatDate(lead.lastUserMessageTime)}</div>
                      <div>\${lead.lastUserMessageText ? lead.lastUserMessageText.substring(0, 60) : '-'}</div>
                    </td>
                    <td>
                      \${isFinished 
                        ? (lead.hasDesign ? '<span style="color: #2a9d8f;">✅ Con diseño</span>' : '-')
                        : \`Paso \${lead.followUpStep || 0}<div class="small">\${formatDate(lead.followUpSentAt)}</div>\`
                      }
                    </td>
                  </tr>
                \`).join('');
              }

              async function loadLeads() {
                try {
                  const res = await fetch('/api/leads');
                  const data = await res.json();
                  const leads = data.leads || [];
                  
                  renderMetrics(leads);
                  
                  // Filtrar leads según la sección actual
                  if (currentSection === 'noResponse') {
                    const noResponseLeads = leads.filter(l => l.needsResponse);
                    renderTable(noResponseLeads, 'noResponseTable', false);
                  } else if (currentSection === 'finished') {
                    const finishedLeads = leads.filter(l => l.isFinished);
                    renderTable(finishedLeads, 'finishedTable', true);
                  } else {
                    // Todos los leads
                    renderTable(leads, 'leadsTable', false);
                  }
                } catch (error) {
                  console.error('Error al cargar leads:', error);
                  document.getElementById('leadsTable').innerHTML = '<tr><td colspan="7" class="small">Error al cargar datos</td></tr>';
                }
              }

              loadLeads();
              setInterval(loadLeads, 30000);
            </script>
          </body>
        </html>
      `);
    });

    // Endpoint raíz
    this.app.get('/', (req, res) => {
      res.send(`
        <html>
          <head>
            <title>WhatsApp Bot - Alcohn</title>
            <style>
              body { font-family: Arial; text-align: center; padding: 50px; }
              a { display: inline-block; margin: 10px; padding: 10px 20px; background: #25D366; color: white; text-decoration: none; border-radius: 5px; }
              a:hover { background: #20BA5A; }
            </style>
          </head>
          <body>
            <h1>🤖 WhatsApp Bot - Alcohn</h1>
            <p>Bot de ventas automatizado para sellos de bronce</p>
            <div>
              <a href="/qr-page">Ver QR Code</a>
              <a href="/status">Ver Estado</a>
              <a href="/logs">Ver Logs en Tiempo Real</a>
              <a href="/dashboard/leads">Dashboard de Leads</a>
            </div>
          </body>
        </html>
      `);
    });
  }

  // Método para actualizar el QR code
  updateQR(qr) {
    this.currentQR = qr;
    logger.info('QR code actualizado en servidor web');
  }

  // Método para actualizar estado de conexión
  updateReadyStatus(isReady) {
    this.isReady = isReady;
    logger.info(`Estado de conexión actualizado: ${isReady ? 'Conectado' : 'Desconectado'}`);
  }

  // Iniciar servidor
  start() {
    this.app.listen(this.port, '0.0.0.0', () => {
      logger.info(`🌐 Servidor web iniciado en http://0.0.0.0:${this.port}`);
      logger.info(`📱 QR Code disponible en: http://0.0.0.0:${this.port}/qr-page`);
      logger.info(`📊 Estado disponible en: http://0.0.0.0:${this.port}/status`);
      logger.info(`📋 Logs en tiempo real: http://0.0.0.0:${this.port}/logs`);
      
      // Emitir evento de inicio del servidor web
      eventLogger.whatsappStatusChanged('server_started', { 
        port: this.port,
        message: 'Servidor web iniciado correctamente'
      });
    });
  }
}

module.exports = QRServer;

