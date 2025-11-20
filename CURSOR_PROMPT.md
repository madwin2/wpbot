# PROMPT PARA CURSOR AI

Copia este prompt y pégalo en Cursor después de cargar todos los archivos .md en tu proyecto.

---

## 🎯 PROMPT PRINCIPAL

```
Necesito que me ayudes a crear un chatbot de ventas para WhatsApp Web usando Node.js.

CONTEXTO DE NEGOCIO:
- Empresa: Alcohn, fabricante de sellos de bronce en Mar del Plata, Argentina
- Producto: Sellos de bronce mecanizados con CNC
- Objetivo: Automatizar primer contacto de ventas y calificar leads
- Meta del bot: Conseguir DISEÑO + MEDIDA del cliente para que el vendedor haga muestra y presupuesto

RESTRICCIONES TÉCNICAS:
- NO tenemos API oficial de WhatsApp Business
- Usamos whatsapp-web.js para simular WhatsApp Web
- Integración con Claude API (Anthropic) como LLM para respuestas inteligentes
- Sistema de estados por conversación
- Procesamiento de imágenes (detectar diseños/logos)
- Procesamiento de audios (transcripción)

ARCHIVOS DE ESPECIFICACIÓN INCLUIDOS:
He incluido estos archivos .md en el proyecto que contienen TODA la información necesaria.
Lee estos archivos antes de empezar a codear:

1. README.md - Visión general del proyecto
2. EMBUDO.md - Flujo completo del embudo de ventas, mensajes por fase, objeciones
3. TECHNICAL_SPECS.md - Info técnica precisa de productos (uso por material, accesorios)
4. PROMPT_LLM.md - System prompt EXACTO para Claude API
5. ARCHITECTURE.md - Arquitectura técnica completa, componentes, flujo del sistema
6. EXAMPLES.md - Ejemplos reales de conversaciones exitosas y casos edge
7. package.json - Dependencias necesarias
8. .env.example - Variables de entorno

ESTRUCTURA SUGERIDA DEL CÓDIGO:
/src
  /config
    - whatsapp.config.js    # Configuración de WhatsApp Web
    - claude.config.js      # Configuración de Claude API
    - constants.js          # Constantes (triggers, timing, etc)
  /services
    - WhatsAppService.js      # Conexión y manejo de WhatsApp
    - ClaudeService.js        # Integración con Claude API
    - MessageProcessor.js     # Agrupamiento de mensajes (esperar ~60s)
    - ConversationManager.js  # Estados y lógica del embudo
    - MediaProcessor.js       # Procesar imágenes/audios
    - VendorNotifier.js       # Notificar al vendedor
  /models
    - ConversationState.js  # Modelo de estado de conversación
    - Message.js            # Modelo de mensaje
  /utils
    - validators.js         # Validaciones
    - logger.js            # Sistema de logs
    - helpers.js           # Funciones auxiliares
  /data
    - activeChats.json     # Chats activos (o usar SQLite)
  - index.js               # Entry point

REQUISITOS FUNCIONALES PRINCIPALES:

1. DETECCIÓN DE TRIGGER
   - Solo activarse con keywords específicos (configurables en .env)
   - No responder a conversaciones ya iniciadas por vendedores
   
2. AGRUPAMIENTO DE MENSAJES
   - Cliente puede enviar múltiples mensajes seguidos
   - Sistema debe esperar ~60 segundos sin nuevos mensajes antes de procesar
   - Responder al conjunto completo, no mensaje por mensaje
   
3. PROCESAMIENTO DE MEDIA
   - Imágenes: Usar Claude Vision para detectar si es un diseño/logo
   - Audios: Transcribir con Whisper API (OpenAI)
   
4. GESTIÓN DE ESTADOS
   - Cada número tiene un estado de conversación
   - Estados: initial → education → collection → complete
   - Trackear: material, medida, diseño, tipo de uso
   
5. INTEGRACIÓN CON CLAUDE
   - Construir prompt dinámico basado en estado actual
   - Inyectar contexto relevante (fase, info recopilada, historial)
   - Detectar palabra clave "HANDOFF_VENDEDOR" en respuesta
   
6. NOTIFICACIÓN AL VENDEDOR
   - Cuando se complete objetivo (diseño + medida)
   - Enviar resumen estructurado vía WhatsApp
   - Adjuntar imagen de diseño si existe
   - Desactivar bot para ese número después de handoff
   
7. TIMING Y UX
   - Simular "escribiendo..." antes de responder
   - Delay aleatorio 55-65 segundos para parecer humano
   - No responder instantáneamente

PRIORIDAD DE IMPLEMENTACIÓN:
1. [CRÍTICO] Conexión WhatsApp + detección de mensajes
2. [CRÍTICO] Integración con Claude API + prompt system
3. [CRÍTICO] Sistema de estados básico
4. [IMPORTANTE] Agrupamiento de mensajes (timer de 60s)
5. [IMPORTANTE] Detección de objetivo cumplido + notificación vendedor
6. [ÚTIL] Procesamiento de imágenes
7. [ÚTIL] Procesamiento de audios
8. [BONUS] Logs y métricas

REGLAS TÉCNICAS IMPORTANTES:

✅ HACER:
- Seguir EXACTAMENTE el system prompt de PROMPT_LLM.md
- Validar que no se mencione "soplete para cuero" (error técnico - ver TECHNICAL_SPECS.md)
- Usar info técnica precisa de TECHNICAL_SPECS.md
- Logging detallado de eventos importantes
- Manejo de errores robusto (API down, WhatsApp disconnect, etc)

❌ NO HACER:
- No inventar mensajes o flujos que no estén en EMBUDO.md
- No cambiar el system prompt sin consultar
- No almacenar data sensible en logs
- No responder a números que ya tuvieron handoff

EMPECEMOS:
Por favor, ayúdame a implementar este sistema. 

Paso 1: Confirma que leíste y entendiste los archivos .md
Paso 2: Propón la estructura de archivos exacta que vas a crear
Paso 3: Empecemos con los componentes críticos primero

¿Qué necesitas para arrancar?
```

---

## 📋 CHECKLIST PARA CURSOR

Antes de pedirle a Cursor que genere código, asegúrate de:

- [ ] Todos los archivos .md están en el proyecto
- [ ] package.json está en el proyecto  
- [ ] .env.example está en el proyecto
- [ ] Le diste el prompt completo de arriba a Cursor
- [ ] Cursor confirmó que leyó los archivos de especificación

---

## 💡 TIPS PARA TRABAJAR CON CURSOR

1. **Primero estructura, luego implementación**
   - Pídele que cree la estructura de carpetas y archivos vacíos
   - Revisa que coincida con ARCHITECTURE.md
   - Luego pídele que implemente componente por componente

2. **Referencias específicas**
   - "Implementa WhatsAppService según ARCHITECTURE.md sección WhatsAppService"
   - "Usa el prompt EXACTO de PROMPT_LLM.md para el ClaudeService"

3. **Validación continua**
   - "¿Esto cumple con las reglas de EMBUDO.md?"
   - "¿Estás usando la info técnica correcta de TECHNICAL_SPECS.md?"

4. **Testing incremental**
   - Prueba cada componente individualmente antes de integrar
   - Usa los ejemplos de EXAMPLES.md como casos de prueba

---

## 🎬 FLUJO DE TRABAJO SUGERIDO CON CURSOR

### Fase 1: Setup básico
```
"Crea la estructura de carpetas según ARCHITECTURE.md y 
inicializa package.json con las dependencias necesarias"
```

### Fase 2: Configuración
```
"Crea los archivos de config (whatsapp.config.js, claude.config.js, constants.js)
basándote en .env.example y las specs de ARCHITECTURE.md"
```

### Fase 3: WhatsApp Service
```
"Implementa WhatsAppService completo según ARCHITECTURE.md.
Debe conectar con WhatsApp Web, escuchar mensajes, y enviar respuestas"
```

### Fase 4: Claude Service
```
"Implementa ClaudeService que use el system prompt EXACTO de PROMPT_LLM.md
y construya el contexto dinámico según el estado de conversación"
```

### Fase 5: Conversation Manager
```
"Implementa ConversationManager con el modelo de estado definido en ARCHITECTURE.md
y la lógica de detección de fases del embudo de EMBUDO.md"
```

### Fase 6: Message Processor
```
"Implementa MessageProcessor que agrupe mensajes esperando 60s sin nuevos mensajes,
según lo especificado en ARCHITECTURE.md"
```

### Fase 7: Media Processing
```
"Implementa MediaProcessor para procesar imágenes con Claude Vision
y audios con Whisper API"
```

### Fase 8: Vendor Notifier
```
"Implementa VendorNotifier que genere el resumen estructurado y notifique
al vendedor cuando se complete el objetivo"
```

### Fase 9: Integration
```
"Integra todos los componentes en index.js siguiendo el flujo definido
en ARCHITECTURE.md sección 'Flujo General del Sistema'"
```

### Fase 10: Testing
```
"Ayúdame a testear el sistema usando los ejemplos de EXAMPLES.md como casos de prueba.
Verifica especialmente que:
- Se detecten los triggers correctamente
- Se agrupen los mensajes
- Claude responda según el embudo
- Se notifique al vendedor cuando esté completo"
```

---

## ⚠️ VALIDACIONES IMPORTANTES

Pídele a Cursor que valide:

1. **Info técnica correcta**
   ```
   "Valida que en ningún lugar del código se mencione 'soplete para cuero'.
   Solo madera puede usar soplete. Ver TECHNICAL_SPECS.md"
   ```

2. **System prompt exacto**
   ```
   "¿El prompt que construyes en ClaudeService coincide EXACTAMENTE con PROMPT_LLM.md?"
   ```

3. **Flujo del embudo**
   ```
   "¿Los mensajes generados siguen el flujo definido en EMBUDO.md?"
   ```

4. **Detección de handoff**
   ```
   "¿El sistema detecta 'HANDOFF_VENDEDOR' y ejecuta la notificación?"
   ```

---

## 🐛 SI ALGO NO FUNCIONA

1. **Cursor no entiende algo**
   - Cítale el archivo y sección específica: "Ver ARCHITECTURE.md sección X"
   - Muéstrale ejemplos: "Como en EXAMPLES.md conversación 1"

2. **Código no sigue las specs**
   - "Esto no coincide con EMBUDO.md. Por favor reescríbelo siguiendo exactamente el flujo descrito ahí"

3. **Error técnico en respuestas**
   - "Revisa TECHNICAL_SPECS.md y corrige la info técnica"

---

## ✅ CHECKLIST FINAL

Antes de considerar el proyecto completo:

- [ ] WhatsApp se conecta correctamente con QR
- [ ] Bot detecta keywords trigger
- [ ] Mensajes se agrupan (espera 60s)
- [ ] Claude responde con el system prompt correcto
- [ ] Estados se actualizan correctamente
- [ ] Imágenes se procesan (opcional)
- [ ] Audios se transcriben (opcional)
- [ ] Vendedor recibe notificación cuando objetivo cumplido
- [ ] Bot se desactiva después de handoff
- [ ] Info técnica es correcta (NO soplete para cuero)
- [ ] Logs funcionan correctamente
- [ ] Código tiene manejo de errores
- [ ] Tests básicos pasan

---

**Éxito! 🚀** Una vez que tengas todo funcionando, empieza a probar con conversaciones reales basadas en EXAMPLES.md.
