# 🚀 Guía de Despliegue en Hetzner

Esta guía te ayudará a desplegar el bot de WhatsApp en un servidor Hetzner.

## 📋 Requisitos Previos

- Servidor Hetzner con Ubuntu
- Acceso SSH al servidor
- Node.js 18+ instalado
- Chromium instalado
- PM2 instalado globalmente

## 🔧 Paso 1: Configurar el Servidor (Primera vez)

### Opción A: Usar el script automático

```bash
# En tu máquina local, sube el script al servidor
scp setup-server.sh root@188.245.218.22:/root/

# Conéctate al servidor
ssh root@188.245.218.22

# Ejecuta el script
bash /root/setup-server.sh
```

### Opción B: Configuración manual

```bash
# Conéctate al servidor
ssh root@188.245.218.22

# Instalar Node.js 18.x
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt-get install -y nodejs

# Instalar Chromium
apt-get update
apt-get install -y chromium-browser

# Instalar PM2
npm install -g pm2
pm2 startup systemd -u root --hp /root
systemctl enable pm2-root
```

## 📤 Paso 2: Subir Archivos al Servidor

### Opción A: Usar el script de despliegue

```bash
# En tu máquina local, desde la carpeta del proyecto
chmod +x deploy.sh
./deploy.sh
```

### Opción B: Subir manualmente

```bash
# Crear directorio en el servidor
ssh root@188.245.218.22 "mkdir -p /root/whatsapp-bot"

# Subir archivos (excluyendo node_modules)
rsync -avz --exclude 'node_modules' --exclude '.git' \
  ./ root@188.245.218.22:/root/whatsapp-bot/
```

## 🔐 Paso 3: Configurar Variables de Entorno

```bash
# Conéctate al servidor
ssh root@188.245.218.22

# Crear archivo .env
cd /root/whatsapp-bot
nano .env
```

Contenido del `.env`:

```bash
OPENAI_API_KEY=sk-proj-tu_api_key_aqui
VENDOR_PHONE_NUMBER=+5492234468196
TRIGGER_KEYWORDS=info sellos,quiero info,vengo por instagram

# Configuración del servidor web
ENABLE_WEB_SERVER=true
NODE_ENV=production
PORT=3000

# Opcional
MESSAGE_GROUP_WAIT=60000
RESPONSE_DELAY_MIN=55000
RESPONSE_DELAY_MAX=65000
TYPING_DURATION=3000
LOG_LEVEL=info
```

## 📦 Paso 4: Instalar Dependencias

```bash
cd /root/whatsapp-bot
npm install --production
```

## 🚀 Paso 5: Iniciar el Bot

```bash
# Iniciar con PM2
pm2 start ecosystem.config.js

# Ver estado
pm2 status

# Ver logs
pm2 logs whatsapp-bot

# Guardar configuración de PM2
pm2 save
```

## 📱 Paso 6: Conectar WhatsApp

1. Accede a `http://188.245.218.22:3000/qr-page` en tu navegador
2. Escanea el QR code con WhatsApp móvil:
   - Abre WhatsApp → Configuración → Dispositivos vinculados
   - Toca "Vincular un dispositivo"
   - Escanea el código QR

## ✅ Verificar que Funciona

```bash
# Ver estado del bot
curl http://188.245.218.22:3000/status

# Ver logs en tiempo real
pm2 logs whatsapp-bot --lines 50

# Verificar que WhatsApp está conectado
pm2 logs whatsapp-bot | grep "ready"
```

## 🔄 Comandos Útiles de PM2

```bash
# Reiniciar el bot
pm2 restart whatsapp-bot

# Detener el bot
pm2 stop whatsapp-bot

# Ver logs
pm2 logs whatsapp-bot

# Ver información detallada
pm2 show whatsapp-bot

# Monitorear recursos
pm2 monit

# Reiniciar automático al reiniciar el servidor
pm2 startup
pm2 save
```

## 🐛 Solución de Problemas

### El bot no se conecta a WhatsApp

1. Verifica que Chromium esté instalado:
   ```bash
   which chromium-browser
   ```

2. Verifica los logs:
   ```bash
   pm2 logs whatsapp-bot --err
   ```

3. Verifica que el puerto 3000 esté abierto:
   ```bash
   ufw status
   ```

### Error de permisos con Chromium

Si ves errores de sandbox, verifica que los argumentos de Puppeteer estén correctos en `src/config/whatsapp.config.js`.

### El QR code no aparece

1. Verifica que el servidor web esté corriendo:
   ```bash
   curl http://localhost:3000/status
   ```

2. Verifica los logs:
   ```bash
   pm2 logs whatsapp-bot | grep QR
   ```

### El bot se desconecta frecuentemente

1. Verifica la memoria disponible:
   ```bash
   free -h
   ```

2. Ajusta `max_memory_restart` en `ecosystem.config.js` si es necesario

## 📊 Monitoreo

- **Estado del bot**: `http://188.245.218.22:3000/status`
- **QR Code**: `http://188.245.218.22:3000/qr-page`
- **Logs**: `pm2 logs whatsapp-bot`

## 🔒 Seguridad

- No expongas el archivo `.env` públicamente
- Considera usar un firewall para limitar acceso al puerto 3000
- Usa HTTPS con un proxy reverso (nginx) si es necesario

## 📝 Notas

- La sesión de WhatsApp se guarda en `.wwebjs_auth/` - no elimines este directorio
- Los logs se guardan en `logs/`
- Las imágenes de diseño se guardan en `media/designs/`








