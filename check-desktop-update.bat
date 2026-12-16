@echo off
chcp 65001 >nul
cd /d "%~dp0"
node tools\check-desktop-update.mjs 865
echo.
pause
