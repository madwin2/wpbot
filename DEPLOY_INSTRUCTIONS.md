# 🚀 Instrucciones de Despliegue Rápido

## Opción 1: Usar WSL (Recomendado en Windows)

Si tienes WSL (Windows Subsystem for Linux) instalado:

```bash
# Abrir WSL
wsl

# Ir al directorio del proyecto
cd /mnt/c/Users/julia/Documents/Bot\ Whatsapp\ Embudo\ Simple

# Dar permisos de ejecución
chmod +x deploy-complete.sh

# Ejecutar despliegue
./deploy-complete.sh
```

## Opción 2: Usar Git Bash

Si tienes Git Bash instalado:

```bash
# Abrir Git Bash
# Ir al directorio del proyecto
cd "C:/Users/julia/Documents/Bot Whatsapp Embudo Simple"

# Dar permisos de ejecución
chmod +x deploy-complete.sh

# Ejecutar despliegue
./deploy-complete.sh
```

## Opción 3: Ejecutar comandos manualmente

Si no tienes WSL ni Git Bash, puedes ejecutar los comandos manualmente:

### Paso 1: Subir archivos

```powershell
# Desde PowerShell, usar rsync si está disponible, o usar scp
# Primero, crear el directorio en el servidor
ssh root@188.245.218.22 "mkdir -p /root/whatsapp-bot"

# Subir archivos (necesitarás instalar rsync o usar otro método)
# Opción: usar WinSCP o similar para subir archivos
```

### Paso 2: Conectarse al servidor y configurar

```bash
ssh root@188.245.218.22
cd /root/whatsapp-bot

# Instalar Node.js si no está
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt-get install -y nodejs

# Instalar Chromium
apt-get update
apt-get install -y chromium-browser

# Instalar PM2
npm install -g pm2
pm2 startup systemd -u root --hp /root

# Instalar dependencias
npm install --production

# Crear .env (copiar desde tu máquina local o crearlo manualmente)
nano .env

# Crear directorios
mkdir -p logs media/designs .wwebjs_auth

# Iniciar con PM2
pm2 start ecosystem.config.js
pm2 save
```

## ⚠️ IMPORTANTE: Configurar .env

Antes de iniciar, asegúrate de tener el archivo `.env` en el servidor con:

```bash
OPENAI_API_KEY=tu_api_key_real
VENDOR_PHONE_NUMBER=+5492234468196
TRIGGER_KEYWORDS=info sellos,quiero info,vengo por instagram
ENABLE_WEB_SERVER=true
NODE_ENV=production
PORT=3000
```

## ✅ Verificar Despliegue

Después del despliegue:

1. **Ver estado del bot:**
   ```bash
   ssh root@188.245.218.22
   pm2 status
   pm2 logs whatsapp-bot
   ```

2. **Acceder al QR code:**
   - Abre en tu navegador: `http://188.245.218.22:3000/qr-page`
   - Escanea con WhatsApp

3. **Ver estado:**
   - `http://188.245.218.22:3000/status`

## 🔧 Comandos Útiles

```bash
# Ver logs
pm2 logs whatsapp-bot

# Reiniciar
pm2 restart whatsapp-bot

# Detener
pm2 stop whatsapp-bot

# Ver estado
pm2 status
```








