@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/DigitalPvE.tsx src/lib/version.ts git-commit869.bat git-commit870.bat
git commit -m "870: Kova su DI - frakciju sarasas prisitaiko prie plocio (plansetese viena skiltis, pavadinimai nebenukerpami)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit870.log 2>&1
