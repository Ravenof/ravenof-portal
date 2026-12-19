@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/cards/i18n.ts src/lib/digital/oauth.ts src/app/digital/layout.tsx src/lib/version.ts git-commit895.bat git-commit896.bat
git commit -m "896: web Google prisijungimas grizta i zaidima (be ?next redirect URL), pilnas ekranas islieka po kovos ir visame web zaidime" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit896.log 2>&1
