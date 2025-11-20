# Resumen del Proyecto "Bot Whatsapp Embudo Simple"

## Visión General
- Chatbot de WhatsApp enfocado en la venta consultiva de sellos de bronce.
- Objetivo principal: obtener diseño/logo y medida aproximada para generar muestra digital y pasar al vendedor humano.
- Arquitectura basada en `whatsapp-web.js`, Node.js y procesamiento asistido por OpenAI.

## Flujo de Conversación
1. **Detección de trigger** (palabras exactas como "¡Hola! Quiero más información.", "¿Precio?", etc.).
2. **Fase inicial**: saludo + pregunta por material.
3. **Fase educativa**: respuestas personalizadas según material y recopilación de diseño/medida.
4. **Handoff**: al confirmar diseño (y opcionalmente medida) se envía mensaje final y se desactiva el bot para ese número (`HANDOFF_VENDEDOR`).

## Componentes Principales
- `WhatsAppService`: conexión con WhatsApp, recepción/envío de mensajes, manejo de media.
- `MessageProcessor`: agrupa mensajes, gestiona triggers, coordina respuestas y handoff.
- `ConversationManager`: persiste estados en `src/data/activeChats.json` y controla activación/desactivación.
- `OpenAIService`: genera respuestas adaptadas a cada fase (usa `prompt.js` como guía).
- `MediaProcessor` y `ContextExtractor`: analizan imágenes y extraen datos relevantes (diseño, material, etc.).
- `VendorNotifier`: genera resumen y notifica al vendedor al finalizar.

## Automatizaciones Clave
- Activación solo con triggers exactos (configurables vía `.env`).
- Mensajes largos se dividen únicamente en finales de oración (sin cortar palabras).
- Conversaciones completadas se marcan con `status: "complete"` y no reciben más mensajes, salvo que lleguen nuevamente triggers.
- Limpieza de timers y colas para evitar respuestas fuera de contexto.

## Cambios Recientes
- Normalización robusta de triggers para evitar problemas de codificación UTF-8.
- División de mensajes revisada para cortar en puntos y no fragmentar frases.
- Ignorado explícito de mensajes cuando la conversación ya está completada.
- Desactivación manual de números específicos en el servidor (Hetzner) para frenar respuestas.
- Ajustes en `activeChats.json` del servidor para registrar números completados.

## Despliegue y Operación
- Despliegue en Hetzner (`/root/whatsapp-bot`) mediante scripts `deploy.sh` / `deploy.ps1` o sincronización manual.
- Dependencias clave: Node.js 18+, Chromium, PM2.
- Servicios auxiliares: panel web (`qr-page`, `status`, `logs`) y logs en `logs/app.log`.
- Variables de entorno (`.env`): `OPENAI_API_KEY`, `VENDOR_PHONE_NUMBER`, `TRIGGER_KEYWORDS`, tiempos de espera, etc.

## Estado Actual (noviembre 2025)
- Base de triggers por defecto: "¡Hola! Quiero más información.", "¡Hola! Me gustaría conseguir más información sobre esto.", "¿Cuánto cuesta?", "¿Precio?".
- Números con conversación marcada como completada en Hetzner:
  - `5493512487007`
  - `5493764895857`
  - `5492215037697`
  - `5493876328058`
- Código local y servidor sincronizados en la lógica central. `activeChats.json` del servidor contiene los estados más recientes.

## Próximos Pasos Sugeridos
- Sincronizar `activeChats.json` del servidor con la copia local si se necesita respaldo completo.
- Implementar control de acceso para evitar reactivación accidental de números completos.
- Considerar interfaz para gestión manual de conversaciones (activar/desactivar, ver estado).
