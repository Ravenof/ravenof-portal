@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/progression/ChoiceModals.tsx src/lib/version.ts git-commit909.bat
git commit -m "909: pakuotes pasirinkimo langas kompiuteryje - pakuotes vaizdas visas, nebenukerpamas apacioje" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit909.log 2>&1
