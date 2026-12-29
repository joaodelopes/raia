@echo off
rem Liga o servidor do Raia neste computador e, se houver cloudflared, cria um link para os amigos.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta o Node.js. Instala-o com:  winget install OpenJS.NodeJS.LTS
  echo Depois fecha esta janela e abre este ficheiro outra vez.
  pause
  exit /b 1
)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo Sem o cloudflared, joga-se apenas neste computador e na mesma rede Wi-Fi.
  echo Para jogar pela internet:  winget install Cloudflare.cloudflared
) else (
  start "Link para os amigos: procura https://...trycloudflare.com" cmd /k cloudflared tunnel --url http://localhost:8080
)
echo.
echo Deixa esta janela aberta enquanto jogam. Para parar, fecha-a.
echo.
node server\servidor.ts
pause
