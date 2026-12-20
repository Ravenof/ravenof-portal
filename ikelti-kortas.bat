@echo off
chcp 65001 >nul
cd /d "%~dp0"
node tools\cards-sync-figma.mjs --only 3,4,74,97,100,101,102,104,110,142,148,158,167,206,215,216,218,228,247,264,270,277,296,297,299,317,398,405,426,434,435,494,501,520 --apply > kortu-ikelimas.log 2>&1
type kortu-ikelimas.log
echo.
echo BAIGTA - langa galima uzdaryti
pause
