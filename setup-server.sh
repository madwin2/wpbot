#!/bin/bash

# Script para configurar el servidor Hetzner por primera vez
# Ejecutar en el servidor: bash <(curl -s https://raw.githubusercontent.com/...) o subir y ejecutar

set -e

echo "🔧 Configurando servidor Hetzner para WhatsApp Bot..."

# Actualizar sistema
echo "📦 Actualizando sistema..."
apt-get update
apt-get upgrade -y

# Instalar Node.js 18.x
echo "📦 Instalando Node.js..."
if ! command -v node &> /dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
  apt-get install -y nodejs
else
  echo "✅ Node.js ya está instalado: $(node --version)"
fi

# Instalar Chromium
echo "📦 Instalando Chromium..."
if ! command -v chromium-browser &> /dev/null; then
  apt-get install -y chromium-browser
else
  echo "✅ Chromium ya está instalado"
fi

# Instalar PM2 globalmente
echo "📦 Instalando PM2..."
if ! command -v pm2 &> /dev/null; then
  npm install -g pm2
  pm2 startup systemd -u root --hp /root
  systemctl enable pm2-root
else
  echo "✅ PM2 ya está instalado"
fi

# Instalar dependencias del sistema para Chromium
echo "📦 Instalando dependencias de Chromium..."
apt-get install -y \
  ca-certificates \
  fonts-liberation \
  libappindicator3-1 \
  libasound2 \
  libatk-bridge2.0-0 \
  libatk1.0-0 \
  libc6 \
  libcairo2 \
  libcups2 \
  libdbus-1-3 \
  libexpat1 \
  libfontconfig1 \
  libgbm1 \
  libgcc1 \
  libglib2.0-0 \
  libgtk-3-0 \
  libnspr4 \
  libnss3 \
  libpango-1.0-0 \
  libpangocairo-1.0-0 \
  libstdc++6 \
  libx11-6 \
  libx11-xcb1 \
  libxcb1 \
  libxcomposite1 \
  libxcursor1 \
  libxdamage1 \
  libxext6 \
  libxfixes3 \
  libxi6 \
  libxrandr2 \
  libxrender1 \
  libxss1 \
  libxtst6 \
  lsb-release \
  wget \
  xdg-utils

# Configurar firewall (opcional - abrir puerto 3000)
echo "🔥 Configurando firewall..."
if command -v ufw &> /dev/null; then
  ufw allow 22/tcp
  ufw allow 3000/tcp
  echo "✅ Reglas de firewall configuradas"
fi

# Crear directorio del proyecto
echo "📁 Creando directorio del proyecto..."
mkdir -p /root/whatsapp-bot
cd /root/whatsapp-bot

echo "✅ Configuración del servidor completada!"
echo ""
echo "📝 Próximos pasos:"
echo "1. Sube los archivos del proyecto al servidor"
echo "2. Crea el archivo .env con las variables de entorno"
echo "3. Ejecuta: npm install"
echo "4. Ejecuta: pm2 start ecosystem.config.js"
echo ""
echo "📱 Luego accede a http://$(hostname -I | awk '{print $1}'):3000/qr-page para ver el QR code"








