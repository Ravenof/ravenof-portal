@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/cards/i18n.ts src/lib/version.ts git-commit895.bat
git commit -m "895: EN kortos - priesininko kalade nebelieka LT (lauktas vertimu krovimas), PvP kortos rodomos savo kalba" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit895.log 2>&1
