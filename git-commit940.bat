@echo off
rem Paketu saugumo atnaujinimas (Next.js 15.3.8 -> 15.5.31 ir kt.). Leisti PO 939.
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
copy /y package.json _claude_tmp\pk940\senas-package.json >nul || goto :fail
copy /y package-lock.json _claude_tmp\pk940\senas-package-lock.json >nul || goto :fail
copy /y _claude_tmp\pk940\package.json package.json >nul || goto :atgal
copy /y _claude_tmp\pk940\package-lock.json package-lock.json >nul || goto :atgal
call npm install --no-audit --no-fund || goto :atgal
echo Bandomasis build, luktelek 1-3 min...
call npm run build > build940.log 2>&1 || goto :atgal
(
git add package.json package-lock.json tsconfig.json git-commit940.bat
git commit -m "940: paketu saugumo atnaujinimas (Next.js 15.5.31, Capacitor 8.7, ws, sharp)" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit940.log 2>&1
type commit940.log
exit /b 0
:atgal
copy /y _claude_tmp\pk940\senas-package.json package.json >nul
copy /y _claude_tmp\pk940\senas-package-lock.json package-lock.json >nul
powershell -NoProfile -Command "Get-Content build940.log -Tail 25"
echo Grazinami seni paketai...
call npm install --no-audit --no-fund
:fail
echo.
echo === KLAIDA: niekas neikelta, seni paketai grazinti. Atsiusk Claude sio lango ekrano nuotrauka ===
exit /b 1
