@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialOverlay.tsx src/lib/version.ts git-commit874.bat
git commit -m "874: mokymai - tikslo juosta nebedengia prieso portreto ir jo gyvybiu (tikslas kairiau portreto, Praleisti desiniau)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit874.log 2>&1
