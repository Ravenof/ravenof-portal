@echo off
rem Dvigubas paspaudimas: web beta, tada (jei pavyko) web prod
cd /d "%~dp0"
call web-release.bat beta || goto :fail
call web-release.bat prod || goto :fail
echo.
echo === OK: play.ravenof.lt atnaujintas ===
pause
exit /b 0
:fail
echo.
echo === KLAIDA: atsiusk Claude sio lango ekrano nuotrauka ===
pause
exit /b 1
