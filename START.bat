@echo off
title WhatsApp AutoSave
color 0A

echo.
echo  ========================================
echo    WhatsApp AutoSave - Starting...
echo  ========================================
echo.

:: Go to the backend folder
cd /d "%~dp0backend"

:: Add firewall rules (needs admin)
netsh advfirewall firewall add rule name="WhatsApp AutoSave" dir=in action=allow protocol=TCP localport=3001 >nul 2>&1
netsh advfirewall firewall add rule name="WhatsApp AutoSave Server" dir=in action=allow protocol=TCP localport=3000 >nul 2>&1

echo  Starting Web Server...
echo.

:: Start consolidated server in new window
start "WhatsApp AutoSave" cmd /k "title WhatsApp-AutoSave-Server && color 0B && node server.js"

echo  ========================================
echo   Server started!
echo.
echo   Open your browser at:
echo   http://localhost:3000
echo  ========================================
echo.

:: Open browser automatically
timeout /t 3 /nobreak >nul
start http://localhost:3000

exit