@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js 22 ou mais novo em https://nodejs.org e tente de novo. & pause & exit /b 1)
node -e "process.exit(parseInt(process.versions.node) < 22 ? 1 : 0)" || (echo Seu Node.js e antigo. Instale a versao 22 ou mais nova em https://nodejs.org e tente de novo. & pause & exit /b 1)
echo Preparando o SimpleFi...
call npm install --no-fund --no-audit || (echo Falha ao instalar. & pause & exit /b 1)
call npm run build || (echo Falha ao montar a tela. & pause & exit /b 1)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3333"
call npm start
pause
