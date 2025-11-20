# ARQUITECTURA TÉCNICA - CHATBOT WHATSAPP

## 🏗️ STACK TECNOLÓGICO

- **Runtime**: Node.js (v18+)
- **WhatsApp**: whatsapp-web.js
- **LLM**: OpenAI API (GPT-4)
- **Transcripción**: OpenAI Whisper API (para audios)
- **Visión**: OpenAI Vision (GPT-4 Vision para detectar diseños en imágenes)
- **Base de datos**: JSON file (simple) o SQLite (para producción)
- **Logger**: Winston o similar

---

## 📁 ESTRUCTURA DEL PROYECTO

```
/chatbot-alcohn
├── .env
├── .env.example
├── package.json
├── README.md
├── EMBUDO.md
├── TECHNICAL_SPECS.md
├── PROMPT_LLM.md
├── ARCHITECTURE.md
├── EXAMPLES.md
│
├── /src
│   ├── index.js                    # Entry point
│   │
│   ├── /config
│   │   ├── whatsapp.config.js      # Config de WhatsApp
│   │   ├── openai.config.js        # Config de OpenAI API
│   │   └── constants.js            # Constantes globales
│   │
│   ├── /services
│   │   ├── WhatsAppService.js      # Conexión y manejo de WhatsApp
│   │   ├── OpenAIService.js         # Integración con OpenAI API
│   │   ├── MessageProcessor.js     # Agrupamiento y procesamiento
│   │   ├── ConversationManager.js  # Estados y lógica del embudo
│   │   ├── MediaProcessor.js       # Procesar imágenes/audios
│   │   └── VendorNotifier.js       # Notificar al vendedor
│   │
│   ├── /models
│   │   ├── ConversationState.js    # Clase para estado de conversación
│   │   └── Message.js              # Clase para mensajes
│   │
│   ├── /utils
│   │   ├── validators.js           # Validación de datos
│   │   ├── logger.js               # Sistema de logs
│   │   └── helpers.js              # Funciones auxiliares
│   │
│   └── /data
│       ├── activeChats.json        # Chats activos (runtime)
│       └── conversions.json        # Log de conversiones
│
└── /logs
    └── app.log
```

---

## 🔄 FLUJO GENERAL DEL SISTEMA

```
1. WhatsApp recibe mensaje
         ↓
2. WhatsAppService detecta mensaje
         ↓
3. ¿Es mensaje trigger? → SI
         ↓
4. ConversationManager crea nuevo estado
         ↓
5. MessageProcessor agrupa mensajes (espera 60s)
         ↓
6. MediaProcessor procesa imágenes/audios
         ↓
7. OpenAIService genera respuesta
         ↓
8. ConversationManager actualiza estado
         ↓
9. ¿Objetivo cumplido? → NO → Volver a esperar mensaje
         ↓ SI
10. VendorNotifier envía resumen al vendedor
         ↓
11. ConversationManager desactiva bot para ese número
```

---

## 📦 COMPONENTES PRINCIPALES

### **1. WhatsAppService**

**Responsabilidades**:
- Conectar con WhatsApp Web usando QR
- Escuchar mensajes entrantes
- Enviar mensajes salientes
- Descargar media (imágenes, audios)
- Simular "escribiendo..." antes de responder

**Métodos principales**:
```javascript
class WhatsAppService {
  async initialize()
  async onMessage(callback)
  async sendMessage(number, text)
  async sendTyping(number, duration)
  async downloadMedia(message)
  async isConnected()
}
```

---

### **2. MessageProcessor**

**Responsabilidades**:
- Detectar mensaje trigger
- Agrupar mensajes del mismo número
- Esperar ~60s sin nuevos mensajes antes de procesar
- Coordinar procesamiento de media

**Métodos principales**:
```javascript
class MessageProcessor {
  constructor(whatsappService, conversationManager)
  
  async handleIncomingMessage(number, message)
  isTriggerMessage(message)
  addToPendingQueue(number, message)
  resetTimer(number)
  async processGroupedMessages(number)
}
```

**Lógica de agrupamiento**:
```javascript
// Almacenar mensajes en cola
pendingMessages = {
  '+5492234567890': [
    { timestamp, text, type, media },
    { timestamp, text, type, media }
  ]
}

// Cada vez que llega mensaje → reiniciar timer de 60s
// Cuando pasan 60s sin mensajes → procesar todos juntos
```

---

### **3. ConversationManager**

**Responsabilidades**:
- Crear y mantener estados de conversación
- Detectar fase del embudo
- Extraer info clave (material, medida, diseño)
- Decidir si objetivo está cumplido
- Persistir estados

**Métodos principales**:
```javascript
class ConversationManager {
  createConversation(number)
  getConversation(number)
  updateConversation(number, data)
  isActive(number)
  deactivate(number)
  analyzeContext(messages)
  isObjectiveComplete(conversationState)
}
```

**Estado de conversación**:
```javascript
{
  number: '+5492234567890',
  status: 'active', // 'active' | 'complete' | 'abandoned'
  phase: 'education', // 'initial' | 'education' | 'collection' | 'complete'
  
  // Datos recopilados
  material: 'cuero',
  useCase: 'commercial', // 'commercial' | 'gift' | 'personal'
  hasDesign: true,
  designType: 'image', // 'image' | 'description' | 'confirmed'
  hasSize: true,
  sizeValue: '5x3cm',
  
  // Contexto
  intensiveUse: true,
  complexDesign: false,
  
  // Metadata
  startTime: '2025-11-05T10:30:00Z',
  lastMessageTime: '2025-11-05T10:35:00Z',
  messages: [...],
  
  // Media
  designImagePath: '/media/designs/1234567890.jpg'
}
```

---

### **4. OpenAIService**

**Responsabilidades**:
- Construir prompt con estado actual
- Llamar a OpenAI API
- Detectar "HANDOFF_VENDEDOR" en respuesta
- Manejar errores de API

**Métodos principales**:
```javascript
class OpenAIService {
  async generateResponse(conversationState, groupedMessages)
  buildSystemPrompt(conversationState)
  buildMessages(conversationHistory, currentMessages)
  detectHandoff(response)
}
```

**Construcción del prompt**:
```javascript
const systemPrompt = PROMPT_BASE + `
Fase: ${conversationState.phase}
Tiene diseño: ${conversationState.hasDesign}
Tiene medida: ${conversationState.hasSize}
Material: ${conversationState.material || 'No detectado'}
Tipo de uso: ${conversationState.useCase || 'No detectado'}
`;

const messages = [
  ...conversationState.messages.map(m => ({
    role: m.isBot ? 'assistant' : 'user',
    content: m.text
  })),
  {
    role: 'user',
    content: currentGroupedMessagesText
  }
];
```

---

### **5. MediaProcessor**

**Responsabilidades**:
- Procesar imágenes (detectar si es logo/diseño)
- Transcribir audios
- Extraer info relevante de media

**Métodos principales**:
```javascript
class MediaProcessor {
  async processImage(imageBuffer, conversationState)
  async transcribeAudio(audioBuffer)
  async analyzeIfDesign(imageBuffer)
}
```

**Procesamiento de imagen**:
```javascript
// Usar OpenAI Vision para analizar
const analysis = await openaiVision({
  image: imageBuffer,
  prompt: `Analiza esta imagen. ¿Es un logo, diseño, o marca comercial? 
  Describe brevemente qué contiene. Si tiene texto, extráelo.`
});

// Guardar imagen si parece ser diseño
if (analysis.looksLikeDesign) {
  const filePath = await saveImage(imageBuffer, number);
  conversationState.designImagePath = filePath;
  conversationState.hasDesign = true;
}
```

---

### **6. VendorNotifier**

**Responsabilidades**:
- Generar resumen de conversación
- Enviar notificación al número del vendedor
- Reenviar imagen de diseño si existe
- Loguear conversión

**Métodos principales**:
```javascript
class VendorNotifier {
  async notify(conversationState)
  generateSummary(conversationState)
  async sendToVendor(summary, designImage)
}
```

**Formato de notificación**:
```
🎯 NUEVO LEAD CALIFICADO

📱 Número: +54 9 223 456-7890
👤 Tipo: 💼 EMPRENDIMIENTO
🎨 Material: Cuero
📏 Medida: 5x3cm
🖼️ Diseño: ✅ IMAGEN RECIBIDA

🔍 CONTEXTO:
- Uso intensivo/comercial
- Carteras de cuero
- Prefiere trabajo en frío

⚡ PRÓXIMO PASO:
1. Verificar viabilidad técnica
2. Armar muestra digital
3. Presupuesto completo
```

---

## 🔐 VARIABLES DE ENTORNO

```bash
# .env
OPENAI_API_KEY=sk-xxxxx

VENDOR_PHONE_NUMBER=+5492234567890
TRIGGER_KEYWORDS=info sellos,quiero info,vengo por instagram

# Opcional
DATABASE_TYPE=json # 'json' o 'sqlite'
LOG_LEVEL=info
RESPONSE_DELAY_MIN=55000 # ms
RESPONSE_DELAY_MAX=65000 # ms
```

---

## ⚙️ CONFIGURACIONES IMPORTANTES

### **Timing de respuestas**:
```javascript
const RESPONSE_TIMING = {
  messageGroupWait: 60000, // 60s sin mensajes → procesar
  typingDuration: 3000, // 3s "escribiendo..."
  responseDelayMin: 55000, // 55s delay mínimo
  responseDelayMax: 65000, // 65s delay máximo
};
```

### **Detección de trigger**:
```javascript
const TRIGGER_CONFIG = {
  keywords: process.env.TRIGGER_KEYWORDS.split(','),
  caseSensitive: false,
  exactMatch: false, // Buscar keyword en cualquier parte del mensaje
};

function isTriggerMessage(text) {
  const normalized = text.toLowerCase().trim();
  return TRIGGER_CONFIG.keywords.some(kw => 
    normalized.includes(kw.toLowerCase())
  );
}
```

### **Límites y seguridad**:
```javascript
const LIMITS = {
  maxMessagesPerConversation: 50,
  conversationTimeout: 24 * 60 * 60 * 1000, // 24 horas
  maxImageSize: 10 * 1024 * 1024, // 10MB
  maxAudioDuration: 60, // 60 segundos
};
```

---

## 🗄️ PERSISTENCIA DE DATOS

### **Opción 1: JSON (Simple, para empezar)**

```javascript
// activeChats.json
{
  "chats": {
    "+5492234567890": {
      // ... conversation state
    }
  },
  "lastUpdated": "2025-11-05T10:45:00Z"
}

// Guardar cada vez que cambia
fs.writeFileSync('data/activeChats.json', JSON.stringify(data, null, 2));
```

### **Opción 2: SQLite (Para producción)**

```sql
CREATE TABLE conversations (
  id INTEGER PRIMARY KEY,
  number TEXT UNIQUE,
  status TEXT,
  phase TEXT,
  material TEXT,
  use_case TEXT,
  has_design BOOLEAN,
  has_size BOOLEAN,
  size_value TEXT,
  design_image_path TEXT,
  start_time DATETIME,
  last_message_time DATETIME,
  messages TEXT, -- JSON
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE conversions (
  id INTEGER PRIMARY KEY,
  conversation_id INTEGER,
  converted_at DATETIME,
  summary TEXT,
  FOREIGN KEY(conversation_id) REFERENCES conversations(id)
);
```

---

## 🚨 MANEJO DE ERRORES

```javascript
// En cada servicio
try {
  await operation();
} catch (error) {
  logger.error('Error en X:', error);
  
  // Si es error de API de OpenAI
  if (error.status === 429) {
    // Rate limit → esperar y reintentar
    await sleep(5000);
    return retry();
  }
  
  // Si es error crítico → notificar al vendedor
  if (isCriticalError(error)) {
    await notifyVendorError(number, error);
  }
  
  // Respuesta de fallback al cliente
  await sendFallbackMessage(number);
}
```

**Mensaje de fallback**:
```
"Disculpá, tuve un problema técnico. Te contacto en un momento! Mientras tanto podés escribirme cualquier duda 😊"
```

---

## 📊 LOGGING

```javascript
// Niveles de log
logger.info('Nuevo chat activado', { number, trigger });
logger.debug('Mensajes agrupados', { number, count });
logger.warn('Conversación sin actividad', { number, lastMessage });
logger.error('Error en OpenAI API', { error, number });

// Eventos importantes a loguear:
- Conversación iniciada
- Diseño recibido
- Medida detectada
- Objetivo cumplido
- Handoff a vendedor
- Errores
- Abandono (24hs sin respuesta)
```

---

## 🧪 TESTING

### **Tests unitarios** (Jest):
```javascript
// tests/MessageProcessor.test.js
test('detecta mensaje trigger correctamente', () => {
  const processor = new MessageProcessor();
  expect(processor.isTriggerMessage('hola info sellos')).toBe(true);
  expect(processor.isTriggerMessage('hola')).toBe(false);
});

// tests/ConversationManager.test.js
test('detecta objetivo cumplido', () => {
  const state = {
    hasDesign: true,
    hasSize: true
  };
  expect(manager.isObjectiveComplete(state)).toBe(true);
});
```

### **Tests de integración**:
- Simular conversación completa
- Verificar que se notifica al vendedor
- Verificar que se desactiva el bot

---

## 🚀 DEPLOYMENT

### **Opción 1: VPS (Recomendado)**
```bash
# PM2 para mantener proceso corriendo
npm install -g pm2
pm2 start src/index.js --name chatbot-alcohn
pm2 logs chatbot-alcohn
pm2 restart chatbot-alcohn
```

### **Opción 2: Docker**
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
CMD ["node", "src/index.js"]
```

---

## 🔄 CICLO DE VIDA DE UNA CONVERSACIÓN

```
INICIO → Detectar trigger
  ↓
ACTIVO → Estado: initial
  ↓
Responder con saludo + materiales
  ↓
Estado: education
  ↓
Cliente responde material
  ↓
Dar info específica + pedir diseño/medida
  ↓
Estado: collection
  ↓
Cliente envía diseño + medida
  ↓
Estado: complete
  ↓
Confirmar + Notificar vendedor
  ↓
INACTIVO → Bot se desactiva para ese número
```

---

## 📈 MÉTRICAS A TRACKEAR

```javascript
{
  totalConversationsStarted: 0,
  conversionsCompleted: 0,
  conversionRate: 0,
  averageTimeToDesign: 0,
  averageMessagesToConversion: 0,
  abandonmentRate: 0,
  topMaterials: {},
  topUseCases: {}
}
```

---

## 🔧 OPTIMIZACIONES FUTURAS

1. **Caché de respuestas comunes** (FAQ)
2. **ML para detectar intención sin OpenAI** (ahorrar API calls)
3. **A/B testing de mensajes**
4. **Dashboard web** para ver conversaciones en tiempo real
5. **CRM integration** (HubSpot, Pipedrive, etc)
6. **Múltiples vendedores** (routing según horario/carga)
