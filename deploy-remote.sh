#!/bin/bash
# Script de despliegue remoto - se ejecuta en el servidor Hetzner

set -e
cd /root/whatsapp-bot

echo "📦 Verificando Node.js..."
if ! command -v node &> /dev/null; then
  echo "⚠️  Node.js no encontrado. Instalando..."
  curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
  apt-get install -y nodejs
else
  echo "✅ Node.js instalado: $(node --version)"
fi

echo ""
echo "📦 Verificando Chromium..."
if ! command -v chromium-browser &> /dev/null; then
  echo "⚠️  Chromium no encontrado. Instalando..."
  apt-get update
  apt-get install -y chromium-browser
else
  echo "✅ Chromium instalado"
fi

echo ""
echo "📦 Verificando PM2..."
if ! command -v pm2 &> /dev/null; then
  echo "⚠️  PM2 no encontrado. Instalando..."
  npm install -g pm2
  pm2 startup systemd -u root --hp /root || true
else
  echo "✅ PM2 instalado"
fi

echo ""
echo "🔐 Verificando archivo .env..."
if [ ! -f .env ]; then
  echo "⚠️  Archivo .env no encontrado."
  if [ -f .env.example ]; then
    echo "📋 Creando .env desde .env.example..."
    cp .env.example .env
    echo "✅ Archivo .env creado"
    echo ""
    echo "⚠️  ⚠️  ⚠️  IMPORTANTE ⚠️  ⚠️  ⚠️"
    echo "   Debes editar el archivo .env con tus valores reales:"
    echo "   nano .env"
    echo ""
  else
    echo "❌ No se encontró .env ni .env.example"
    echo "   Crea el archivo .env manualmente"
  fi
else
  echo "✅ Archivo .env encontrado"
fi

echo ""
echo "📁 Creando directorios necesarios..."
mkdir -p logs media/designs .wwebjs_auth
chmod -R 755 logs media .wwebjs_auth

echo ""
echo "📦 Instalando dependencias de Node.js..."
npm install --production

echo ""
echo "🔄 Gestionando proceso PM2..."
pm2 stop whatsapp-bot 2>/dev/null || true
pm2 delete whatsapp-bot 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

echo ""
echo "📊 Estado de PM2:"
pm2 status

echo ""
echo "✅ Despliegue completado!"
echo ""
echo "📱 URLs importantes:"
echo "   QR Code: http://188.245.218.22:3000/qr-page"
echo "   Estado: http://188.245.218.22:3000/status"








