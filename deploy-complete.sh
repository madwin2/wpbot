#!/bin/bash

# Script de despliegue completo para servidor Hetzner
# Hace todo el proceso: configuración, subida de archivos, instalación e inicio

set -e  # Salir si hay algún error

# Configuración
SERVER_IP="188.245.218.22"
SERVER_USER="root"
SERVER_PATH="/root/whatsapp-bot"
LOCAL_PATH="."

# Colores para output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}🚀 DESPLIEGUE COMPLETO - BOT WHATSAPP ALCOHN${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
echo ""

# Verificar que existe .env local
if [ ! -f .env ]; then
  echo -e "${RED}❌ Error: No se encontró archivo .env local${NC}"
  echo -e "${YELLOW}💡 Crea un archivo .env con las variables necesarias${NC}"
  exit 1
fi

echo -e "${YELLOW}📦 Paso 1: Preparando archivos para subir...${NC}"

# Crear archivo temporal con lista de archivos a excluir
cat > .rsync-exclude << EOF
node_modules/
.git/
.wwebjs_auth/
*.log
logs/
media/designs/
.DS_Store
.vscode/
.idea/
*.swp
*.swo
*~
.env.example
README_DEPLOY.md
deploy.sh
deploy-complete.sh
setup-server.sh
EOF

echo -e "${GREEN}✅ Lista de exclusión creada${NC}"

echo ""
echo -e "${YELLOW}📤 Paso 2: Subiendo archivos al servidor...${NC}"

# Sincronizar archivos (excluyendo node_modules y otros)
rsync -avz --progress --exclude-from='.rsync-exclude' \
  -e "ssh -o StrictHostKeyChecking=no" \
  "$LOCAL_PATH/" \
  "$SERVER_USER@$SERVER_IP:$SERVER_PATH/"

# Limpiar archivo temporal
rm .rsync-exclude

echo -e "${GREEN}✅ Archivos subidos correctamente${NC}"

echo ""
echo -e "${YELLOW}🔧 Paso 3: Configurando servidor y desplegando...${NC}"

# Ejecutar comandos en el servidor
ssh -o StrictHostKeyChecking=no "$SERVER_USER@$SERVER_IP" << ENDSSH
  set -e
  
  cd $SERVER_PATH
  
  echo "📦 Verificando Node.js..."
  if ! command -v node &> /dev/null; then
    echo "⚠️  Node.js no encontrado. Instalando..."
    curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
    apt-get install -y nodejs
  else
    echo "✅ Node.js instalado: \$(node --version)"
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
    
    # Intentar copiar desde local si existe
    if [ -f .env.example ]; then
      echo "📋 Creando .env desde .env.example..."
      cp .env.example .env
      echo "✅ Archivo .env creado desde .env.example"
      echo ""
      echo "⚠️  ⚠️  ⚠️  IMPORTANTE ⚠️  ⚠️  ⚠️"
      echo "   Debes editar el archivo .env con tus valores reales:"
      echo "   nano .env"
      echo ""
      echo "   Variables requeridas:"
      echo "   - OPENAI_API_KEY (tu API key real)"
      echo "   - VENDOR_PHONE_NUMBER (+5492234468196)"
      echo ""
      echo "   Después de editar, reinicia el bot:"
      echo "   pm2 restart whatsapp-bot"
      echo ""
    else
      echo "❌ No se encontró .env ni .env.example"
      echo ""
      echo "   Crea el archivo .env manualmente:"
      echo "   nano .env"
      echo ""
      echo "   Con este contenido mínimo:"
      echo "   OPENAI_API_KEY=tu_api_key_real"
      echo "   VENDOR_PHONE_NUMBER=+5492234468196"
      echo "   TRIGGER_KEYWORDS=info sellos,quiero info,vengo por instagram"
      echo "   ENABLE_WEB_SERVER=true"
      echo "   NODE_ENV=production"
      echo "   PORT=3000"
      echo ""
    fi
  else
    echo "✅ Archivo .env encontrado"
    echo "   Verificando que tenga las variables necesarias..."
    if ! grep -q "OPENAI_API_KEY=" .env || ! grep -q "VENDOR_PHONE_NUMBER=" .env; then
      echo "⚠️  El archivo .env existe pero puede estar incompleto"
      echo "   Verifica que tenga OPENAI_API_KEY y VENDOR_PHONE_NUMBER"
    fi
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
  
  # Detener proceso si existe
  pm2 stop whatsapp-bot 2>/dev/null || true
  pm2 delete whatsapp-bot 2>/dev/null || true
  
  # Iniciar proceso
  pm2 start ecosystem.config.js
  
  # Guardar configuración
  pm2 save
  
  echo ""
  echo "📊 Estado de PM2:"
  pm2 status
  
  echo ""
  echo "✅ Despliegue completado!"
  echo ""
  echo "📱 URLs importantes:"
  echo "   QR Code: http://$SERVER_IP:3000/qr-page"
  echo "   Estado: http://$SERVER_IP:3000/status"
  echo ""
  echo "📝 Comandos útiles:"
  echo "   Ver logs: pm2 logs whatsapp-bot"
  echo "   Reiniciar: pm2 restart whatsapp-bot"
  echo "   Estado: pm2 status"
ENDSSH

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}🎉 DESPLIEGUE COMPLETADO EXITOSAMENTE!${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════${NC}"
echo ""
echo -e "${BLUE}📱 Accede a las siguientes URLs:${NC}"
echo -e "   ${YELLOW}QR Code:${NC} http://$SERVER_IP:3000/qr-page"
echo -e "   ${YELLOW}Estado:${NC} http://$SERVER_IP:3000/status"
echo ""
echo -e "${BLUE}📝 Para ver los logs en tiempo real:${NC}"
echo -e "   ${YELLOW}ssh $SERVER_USER@$SERVER_IP${NC}"
echo -e "   ${YELLOW}pm2 logs whatsapp-bot${NC}"
echo ""

