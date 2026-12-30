@echo off
chcp 65001 >nul
set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
if not exist "%TS%" (echo Instale o Tailscale em https://tailscale.com/download e tente de novo. & pause & exit /b 1)
echo Se aparecer um link abaixo, abra-o para autorizar o HTTPS e rode este arquivo de novo.
echo.
"%TS%" serve --bg 3333 || (echo. & echo Nao deu certo. Confira se o Tailscale esta conectado neste computador. & pause & exit /b 1)
echo.
echo Abra no celular o endereco que termina em .ts.net:
"%TS%" serve status
pause
