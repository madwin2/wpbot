# 📦 ÍNDICE DE ARCHIVOS DEL PROYECTO

## 📄 Archivos de Documentación

### **README.md** ⭐ EMPEZAR AQUÍ
Visión general del proyecto, quick start, comandos útiles.
→ Lee esto primero para entender qué hace el sistema.

### **EMBUDO.md** 🎯 CRÍTICO
Flujo completo del embudo de ventas, mensajes por fase, manejo de objeciones.
→ Contiene EXACTAMENTE qué debe decir el bot en cada situación.

### **TECHNICAL_SPECS.md** 🔧 CRÍTICO  
Información técnica precisa de productos: uso por material, accesorios incluidos, diferenciadores.
→ El bot debe usar SOLO la info de este archivo (no inventar).

### **PROMPT_LLM.md** 🤖 CRÍTICO
System prompt EXACTO que se le debe dar a Claude API.
→ Implementar palabra por palabra, incluye todas las reglas y casos edge.

### **ARCHITECTURE.md** 🏗️ IMPORTANTE
Arquitectura técnica completa: componentes, flujo del sistema, estructura de código.
→ Guía para implementar el sistema correctamente.

### **EXAMPLES.md** 💬 ÚTIL
Ejemplos reales de conversaciones: exitosas, con objeciones, casos edge.
→ Usar como casos de prueba y entender patrones de éxito.

### **CURSOR_PROMPT.md** 💻 PARA CURSOR
Prompt específico para usar con Cursor AI, flujo de trabajo sugerido, checklist.
→ Copia esto en Cursor después de cargar todos los archivos en el proyecto.

---

## ⚙️ Archivos de Configuración

### **package.json**
Dependencias del proyecto Node.js.
→ Ejecutar `npm install` con este archivo.

### **.env.example**
Template de variables de entorno.
→ Copiar a `.env` y completar con tus API keys.

---

## 🚀 PASOS PARA EMPEZAR

### Opción 1: Con Cursor AI (Recomendado)

1. Crea una carpeta nueva para el proyecto
2. Copia TODOS estos archivos en la carpeta
3. Abre la carpeta con Cursor
4. Lee **CURSOR_PROMPT.md** y sigue las instrucciones
5. Copia el prompt de CURSOR_PROMPT.md en el chat de Cursor
6. Deja que Cursor genere el código basándose en las specs

### Opción 2: Implementación Manual

1. Lee **README.md** primero
2. Estudia **ARCHITECTURE.md** para entender la estructura
3. Lee **EMBUDO.md** y **TECHNICAL_SPECS.md** para entender la lógica
4. Lee **PROMPT_LLM.md** para saber qué prompt usar
5. Usa **EXAMPLES.md** como guía de casos de prueba
6. Implementa según la estructura en ARCHITECTURE.md

---

## 📋 ORDEN DE LECTURA SUGERIDO

Para desarrollo:
1. README.md (contexto general)
2. ARCHITECTURE.md (estructura técnica)
3. EMBUDO.md (lógica de negocio)
4. PROMPT_LLM.md (integración con Claude)
5. TECHNICAL_SPECS.md (datos precisos)
6. EXAMPLES.md (casos de uso)

Para Cursor:
1. README.md (contexto)
2. CURSOR_PROMPT.md (instrucciones específicas)
3. Los demás archivos (Cursor los leerá según necesite)

---

## ⚠️ ARCHIVOS CRÍTICOS - NO MODIFICAR SIN REVISAR

- **EMBUDO.md** → Cambios afectan las conversiones
- **PROMPT_LLM.md** → Cambios afectan respuestas del bot
- **TECHNICAL_SPECS.md** → Cambios pueden dar info incorrecta a clientes

Si necesitas modificar estos, consulta primero.

---

## 💡 TIPS

- Los archivos .md son documentación de referencia, NO código
- Cursor puede leer estos archivos y generar código basándose en ellos
- Si algo no queda claro, todos los archivos tienen ejemplos detallados
- El sistema está diseñado para ser implementado de forma incremental

---

## 🎯 OBJETIVO FINAL

Un bot de WhatsApp que:
1. Detecta mensajes trigger
2. Guía al cliente naturalmente por el embudo
3. Consigue diseño + medida del cliente
4. Notifica al vendedor con toda la info
5. Se desactiva para dejar que el vendedor siga

Todo sin mencionar precios, de forma natural y efectiva.

---

**¿Dudas?** Cada archivo tiene información detallada y ejemplos.
**¿Listo para empezar?** Lee CURSOR_PROMPT.md si vas a usar Cursor, o README.md si vas manual.
