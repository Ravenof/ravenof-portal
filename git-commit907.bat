@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add apps/digital/src/Splash.tsx public/brand/ravenof-intro.mp4 src/lib/version.ts git-commit907.bat
git commit -m "907: animuotas Ravenof intro (public/brand/ravenof-intro.mp4) vietoj statinio logo po Kaukas Games intro - abu klipai tame paciame video elemente, perejimas per juoda, fono juostos platesniuose ekranuose dazomos pagal video krasta; praleidziama paspaudimu ar klavisu; jei video nepasileidzia - statinis Ravenof logo" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit907.log 2>&1
