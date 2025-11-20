#!/bin/bash

# Script de despliegue para servidor Hetzner
# Uso: ./deploy.sh

set -e  # Salir si hay algún error

echo "🚀 Iniciando despliegue del bot de WhatsApp..."

# Configuración
SERVER_IP="188.245.218.22"
SERVER_USER="root"
SERVER_PATH="/root/whatsapp-bot"
LOCAL_PATH="."

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${YELLOW}📦 Preparando archivos para subir...${NC}"

# Crear archivo temporal con lista de archivos a excluir
cat > .rsync-exclude << EOF
node_modules/
.git/
.wwebjs_auth/
*.log
logs/
media/designs/
.env
.DS_Store
.vscode/
.idea/
*.swp
*.swo
*~
EOF

echo -e "${YELLOW}📤 Subiendo archivos al servidor...${NC}"

# Sincronizar archivos (excluyendo node_modules y otros)
rsync -avz --exclude-from='.rsync-exclude' \
  -e "ssh -o StrictHostKeyChecking=no" \
  "$LOCAL_PATH/" \
  "$SERVER_USER@$SERVER_IP:$SERVER_PATH/"

# Limpiar archivo temporal
rm .rsync-exclude

echo -e "${GREEN}✅ Archivos subidos correctamente${NC}"

echo -e "${YELLOW}🔧 Configurando servidor...${NC}"

# Ejecutar comandos en el servidor
ssh -o StrictHostKeyChecking=no "$SERVER_USER@$SERVER_IP" << 'ENDSSH'
  cd /root/whatsapp-bot
  
  echo "📦 Instalando dependencias..."
  npm install --production
  
  echo "🔐 Verificando archivo .env..."
  if [ ! -f .env ]; then
    echo "⚠️  Archivo .env no encontrado. Por favor, créalo manualmente."
    echo "Ejemplo de contenido:"
    echo "OPENAI_API_KEY=tu_api_key"
    echo "VENDOR_PHONE_NUMBER=+5492234468196"
    echo "TRIGGER_KEYWORDS=info sellos,quiero info,vengo por instagram"
    echo "ENABLE_WEB_SERVER=true"
    echo "NODE_ENV=production"
  else
    echo "✅ Archivo .env encontrado"
  fi
  
  echo "📁 Creando directorios necesarios..."
  mkdir -p logs media/designs .wwebjs_auth
  
  echo "🔄 Reiniciando bot con PM2..."
  pm2 restart whatsapp-bot || pm2 start ecosystem.config.js
  
  echo "📊 Estado de PM2:"
  pm2 status
  
  echo "✅ Despliegue completado!"
ENDSSH

echo -e "${GREEN}🎉 Despliegue finalizado!${NC}"
echo -e "${YELLOW}📱 Accede a http://$SERVER_IP:3000/qr-page para ver el QR code${NC}"
echo -e "${YELLOW}📊 Estado: http://$SERVER_IP:3000/status${NC}"








