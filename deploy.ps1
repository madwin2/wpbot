# Script de despliegue para Windows PowerShell
# Despliega el bot de WhatsApp en servidor Hetzner

$ErrorActionPreference = "Stop"

# Configuración
$SERVER_IP = "188.245.218.22"
$SERVER_USER = "root"
$SERVER_PATH = "/root/whatsapp-bot"
$LOCAL_PATH = Get-Location

Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "🚀 DESPLIEGUE COMPLETO - BOT WHATSAPP ALCOHN" -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# Verificar que ssh esté disponible
$hasSsh = Get-Command ssh -ErrorAction SilentlyContinue
if (-not $hasSsh) {
    Write-Host "❌ Error: No se encontró ssh" -ForegroundColor Red
    Write-Host "💡 Instala OpenSSH o usa Git Bash/WSL" -ForegroundColor Yellow
    exit 1
}

Write-Host "📦 Paso 1: Preparando archivos para subir..." -ForegroundColor Yellow

# Verificar si existe rsync (mejor opción)
$hasRsync = Get-Command rsync -ErrorAction SilentlyContinue

Write-Host "✅ Preparación completada" -ForegroundColor Green

Write-Host ""
Write-Host "📤 Paso 2: Subiendo archivos al servidor..." -ForegroundColor Yellow

# Crear directorio en servidor si no existe
Write-Host "   Creando directorio en servidor..." -ForegroundColor Gray
ssh -o StrictHostKeyChecking=no "${SERVER_USER}@${SERVER_IP}" "mkdir -p ${SERVER_PATH}" 2>&1 | Out-Null

# Subir archivos usando rsync si está disponible, sino usar scp
if ($hasRsync) {
    Write-Host "   Usando rsync (método recomendado)..." -ForegroundColor Gray
    
    # Crear archivo temporal de exclusión
    $excludeFile = Join-Path $env:TEMP "rsync-exclude.txt"
    @(
        "node_modules/",
        ".git/",
        ".wwebjs_auth/",
        "*.log",
        "logs/",
        "media/designs/",
        ".DS_Store",
        ".vscode/",
        ".idea/",
        "*.swp",
        "*.swo",
        ".env.example",
        "README_DEPLOY.md",
        "deploy.sh",
        "deploy-complete.sh",
        "setup-server.sh",
        "deploy.ps1"
    ) | Out-File -FilePath $excludeFile -Encoding ASCII
    
    # Ejecutar rsync
    $rsyncArgs = @(
        "-avz",
        "--progress",
        "--exclude-from=$excludeFile",
        "-e", "ssh -o StrictHostKeyChecking=no",
        "${LOCAL_PATH}/",
        "${SERVER_USER}@${SERVER_IP}:${SERVER_PATH}/"
    )
    
    & rsync @rsyncArgs
    
    Remove-Item $excludeFile -ErrorAction SilentlyContinue
} else {
    Write-Host "   ⚠️  rsync no disponible, usando método alternativo..." -ForegroundColor Yellow
    Write-Host "   Subiendo archivos principales..." -ForegroundColor Gray
    
    # Subir archivos principales con scp
    $itemsToUpload = @("src", "package.json", "ecosystem.config.js", "deploy-remote.sh")
    
    foreach ($item in $itemsToUpload) {
        $itemPath = Join-Path $LOCAL_PATH $item
        if (Test-Path $itemPath) {
            Write-Host "      Subiendo $item..." -ForegroundColor Gray
            if (Test-Path $itemPath -PathType Container) {
                scp -r -o StrictHostKeyChecking=no "$itemPath" "${SERVER_USER}@${SERVER_IP}:${SERVER_PATH}/" 2>&1 | Out-Null
            } else {
                scp -o StrictHostKeyChecking=no "$itemPath" "${SERVER_USER}@${SERVER_IP}:${SERVER_PATH}/" 2>&1 | Out-Null
            }
        }
    }
}

Write-Host "✅ Archivos subidos correctamente" -ForegroundColor Green

Write-Host ""
Write-Host "🔧 Paso 3: Configurando servidor y desplegando..." -ForegroundColor Yellow

# Subir y ejecutar script de despliegue remoto
Write-Host "   Subiendo script de despliegue..." -ForegroundColor Gray
$deployScriptPath = Join-Path $LOCAL_PATH "deploy-remote.sh"
if (Test-Path $deployScriptPath) {
    scp -o StrictHostKeyChecking=no $deployScriptPath "${SERVER_USER}@${SERVER_IP}:/tmp/deploy-remote.sh" 2>&1 | Out-Null
    Write-Host "   Ejecutando configuración en servidor..." -ForegroundColor Gray
    $sshCommand = 'chmod +x /tmp/deploy-remote.sh && bash /tmp/deploy-remote.sh && rm /tmp/deploy-remote.sh'
    ssh -o StrictHostKeyChecking=no "${SERVER_USER}@${SERVER_IP}" $sshCommand
} else {
    Write-Host "   ⚠️  deploy-remote.sh no encontrado, ejecutando comandos directamente..." -ForegroundColor Yellow
    # Ejecutar comandos directamente si no existe el script
    $sshCommand = "cd ${SERVER_PATH}; npm install --production; mkdir -p logs media/designs .wwebjs_auth; pm2 stop whatsapp-bot 2>/dev/null; pm2 delete whatsapp-bot 2>/dev/null; pm2 start ecosystem.config.js; pm2 save"
    ssh -o StrictHostKeyChecking=no "${SERVER_USER}@${SERVER_IP}" $sshCommand
}

Write-Host ""
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Green
Write-Host "🎉 DESPLIEGUE COMPLETADO EXITOSAMENTE!" -ForegroundColor Green
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Green
Write-Host ""
Write-Host "📱 Accede a las siguientes URLs:" -ForegroundColor Cyan
Write-Host "   QR Code: http://${SERVER_IP}:3000/qr-page" -ForegroundColor Yellow
Write-Host "   Estado: http://${SERVER_IP}:3000/status" -ForegroundColor Yellow
Write-Host ""
Write-Host "📝 Para ver los logs:" -ForegroundColor Cyan
Write-Host "   ssh ${SERVER_USER}@${SERVER_IP}" -ForegroundColor Gray
Write-Host "   pm2 logs whatsapp-bot" -ForegroundColor Gray
Write-Host ""
Write-Host "⚠️  IMPORTANTE:" -ForegroundColor Yellow
Write-Host "   Si el archivo .env fue creado desde .env.example," -ForegroundColor Yellow
Write-Host "   debes editarlo con tus valores reales:" -ForegroundColor Yellow
Write-Host "   ssh ${SERVER_USER}@${SERVER_IP}" -ForegroundColor Gray
Write-Host ('   cd ' + ${SERVER_PATH}) -ForegroundColor Gray
Write-Host '   nano .env' -ForegroundColor Gray
Write-Host '   pm2 restart whatsapp-bot' -ForegroundColor Gray
Write-Host ""
