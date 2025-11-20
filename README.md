# CHATBOT DE VENTAS - ALCOHN SELLOS DE BRONCE

Bot automatizado de WhatsApp para calificar leads y nutrir clientes potenciales a través de un embudo de ventas optimizado.

---

## 🎯 OBJETIVO

Automatizar el primer contacto con clientes que responden a publicidad, guiándolos naturalmente hasta conseguir:
1. **Diseño/Logo** del sello que quieren
2. **Medida aproximada**

Una vez obtenidos estos datos, el bot notifica al vendedor con toda la info recopilada para que haga la muestra y presupuesto.

**Regla clave**: El bot NO menciona precios. El cliente debe ver la muestra junto con el precio.

---

## 📚 DOCUMENTACIÓN

Este proyecto incluye documentación completa en archivos Markdown:

1. **[EMBUDO.md](EMBUDO.md)** - Flujo completo del embudo de ventas
   - Fases del embudo
   - Mensajes por fase
   - Manejo de objeciones
   - Casos especiales

2. **[TECHNICAL_SPECS.md](TECHNICAL_SPECS.md)** - Info técnica de productos
   - Uso por material (madera, cuero, lacre, etc)
   - Accesorios incluidos
   - Diferenciadores (bronce, CNC)
   - Reglas técnicas críticas

3. **[PROMPT_LLM.md](PROMPT_LLM.md)** - System prompt para OpenAI
   - Prompt completo para la API
   - Variables dinámicas
   - Ejemplos de respuestas esperadas

4. **[ARCHITECTURE.md](ARCHITECTURE.md)** - Arquitectura técnica
   - Stack tecnológico
   - Estructura del proyecto
   - Flujo del sistema
   - Componentes principales

5. **[EXAMPLES.md](EXAMPLES.md)** - Ejemplos de conversaciones
   - Conversaciones exitosas
   - Manejo de objeciones
   - Casos edge
   - Patrones de éxito

---

## 🚀 QUICK START

### Prerequisitos

- Node.js v18+
- Cuenta de OpenAI (API key para GPT y Whisper)
- WhatsApp instalado en el teléfono

### Instalación

```bash
# Clonar repositorio
git clone [tu-repo]
cd chatbot-alcohn

# Instalar dependencias
npm install

# Configurar variables de entorno
cp .env.example .env
# Editar .env con tus API keys
```

### Configuración

Editar `.env`:
```bash
OPENAI_API_KEY=sk-xxxxx
VENDOR_PHONE_NUMBER=+5492234567890
TRIGGER_KEYWORDS=info sellos,quiero info
```

### Ejecutar

```bash
# Desarrollo
npm run dev

# Producción
npm start

# Con PM2
pm2 start src/index.js --name chatbot-alcohn
```

Al iniciar, se mostrará un QR en la terminal. Escanéalo con WhatsApp para conectar.

---

## 🔧 TECNOLOGÍAS PRINCIPALES

- **whatsapp-web.js** - Conexión con WhatsApp Web
- **openai** - Integración con OpenAI API (GPT-4 para respuestas y Whisper para audios)
- **winston** - Logging
- **dotenv** - Variables de entorno

---

## 📦 ESTRUCTURA DEL PROYECTO

```
/chatbot-alcohn
├── README.md                       # Este archivo
├── EMBUDO.md                       # Documentación del embudo
├── TECHNICAL_SPECS.md              # Especificaciones técnicas
├── PROMPT_LLM.md                   # Prompt para OpenAI
├── ARCHITECTURE.md                 # Arquitectura del sistema
├── EXAMPLES.md                     # Ejemplos de conversaciones
│
├── /src
│   ├── index.js                    # Entry point
│   ├── /config                     # Configuraciones
│   ├── /services                   # Lógica de negocio
│   ├── /models                     # Modelos de datos
│   ├── /utils                      # Utilidades
│   └── /data                       # Datos persistidos
│
└── /logs                           # Archivos de log
```

---

## 🔄 FLUJO DEL SISTEMA

1. Cliente envía mensaje con keyword trigger
2. Bot se activa para ese número
3. Sistema agrupa mensajes (espera ~60s sin nuevos mensajes)
4. Procesa media (imágenes/audios)
5. OpenAI genera respuesta personalizada
6. Bot responde al cliente
7. Actualiza estado de conversación
8. Cuando tiene diseño + medida → Notifica vendedor
9. Bot se desactiva para ese número

---

## 🎯 KEYWORDS TRIGGER

Configurables en `.env`. Por defecto:
- "info sellos"
- "quiero info"
- "vengo por instagram"

El bot solo se activa cuando detecta estos keywords en mensajes de números nuevos.

---

## 📊 MÉTRICAS Y LOGGING

El sistema registra automáticamente:
- Conversaciones iniciadas
- Conversiones exitosas (diseño + medida obtenidos)
- Tasa de conversión
- Tiempo promedio hasta conversión
- Abandonos

Ver logs en: `/logs/app.log`

---

## 🔐 SEGURIDAD Y PRIVACIDAD

- No almacena mensajes completos, solo info relevante
- API keys en variables de entorno (nunca en código)
- Media procesada se elimina después de notificar al vendedor
- Logs no incluyen números completos de teléfono

---

## 🧪 TESTING

```bash
# Tests unitarios
npm test

# Tests de integración
npm run test:integration

# Coverage
npm run test:coverage
```

---

## 🐛 TROUBLESHOOTING

### "QR code expired"
- Volver a ejecutar `npm start`
- Escanear el nuevo QR rápidamente

### "OpenAI API error 429"
- Rate limit alcanzado
- El sistema reintenta automáticamente después de 5s

### "Bot no responde a mensajes"
- Verificar que el keyword trigger esté en el mensaje
- Revisar logs en `/logs/app.log`
- Verificar conexión de WhatsApp Web

### "WhatsApp disconnected"
- Revisar conexión a internet
- Verificar que WhatsApp en el teléfono esté activo
- Reiniciar el bot

---

## 📈 OPTIMIZACIÓN

### Para mejor rendimiento:
1. Usar PM2 en producción
2. Configurar auto-restart on crash
3. Limitar conversaciones activas simultáneas
4. Limpiar datos antiguos periódicamente

### Para mejor conversión:
1. A/B testing de mensajes
2. Analizar abandonos y ajustar embudo
3. Monitorear objeciones frecuentes
4. Ajustar timing de respuestas

---

## 🔮 ROADMAP FUTURO

- [ ] Dashboard web para ver conversaciones en tiempo real
- [ ] Múltiples vendedores (routing por horario)
- [ ] Integración con CRM
- [ ] Respuestas automáticas a FAQ comunes
- [ ] Sistema de follow-up automático (24hs después)
- [ ] Analytics más detallados

---

## 📞 SOPORTE

Para issues técnicos:
1. Revisar documentación en los .md
2. Verificar logs en `/logs/app.log`
3. Revisar ejemplos en `EXAMPLES.md`

---

## 📄 LICENCIA

[Tu licencia aquí]

---

## 🙏 CRÉDITOS

Desarrollado para Alcohn - Sellos de Bronce
Mar del Plata, Argentina

---

## 🚦 ESTADO DEL PROYECTO

- ✅ Documentación completa
- 🔄 En desarrollo
- ⏳ Testing
- ⏳ Producción

---

## 📝 CHANGELOG

### v0.1.0 (Initial)
- Estructura base del proyecto
- Documentación completa
- Integración con WhatsApp Web
- Integración con OpenAI API
- Sistema de estados y embudo
- Notificación a vendedor

---

## ⚡ COMANDOS ÚTILES

```bash
# Ver logs en tiempo real
tail -f logs/app.log

# Ver conversaciones activas
cat data/activeChats.json | jq

# Reiniciar bot
pm2 restart chatbot-alcohn

# Ver estado del bot
pm2 status

# Limpiar datos antiguos
npm run cleanup
```

---

**¿Dudas?** Lee la documentación completa en los archivos .md incluidos.
