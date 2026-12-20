@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add apps/digital/src/Splash.tsx apps/digital/src/main.tsx public/brand/kaukas-games-intro.mp4 src/lib/version.ts git-commit905.bat
git commit -m "905: Kaukas Games studijos intro pries Ravenof logo (public/brand/kaukas-games-intro.mp4) - intro, tada Ravenof logo, tada zaidimas; web kliente seka prasideda paspaudus Zaisti; intro praleidziamas paspaudimu arba klavisu; jei video nepasileidzia - iskart Ravenof logo; meniu muzika tyli kol groja intro" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit905.log 2>&1
