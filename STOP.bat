@echo off
title Stopping WhatsApp AutoSave
color 0C

echo.
echo  Stopping all AutoSave processes...
echo.

:: Kill node processes
taskkill /f /im node.exe >nul 2>&1

echo  All stopped!
echo.
pause