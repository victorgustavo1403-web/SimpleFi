@echo off
chcp 65001 >nul
cd /d "%~dp0"
curl -s -o nul http://localhost:3333/api/saude || (echo Abra o SimpleFi primeiro, pelo iniciar.bat, e tente de novo. & pause & exit /b 1)
echo Modo de edicao: salve um arquivo no VS Code e a tela muda sozinha.
echo Atencao: os lancamentos mostrados sao os seus, de verdade.
call npx vite --port 5173 --strictPort --open
pause
