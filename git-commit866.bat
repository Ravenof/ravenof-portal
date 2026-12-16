@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/ui/CardFinishLayer.tsx src/lib/version.ts tools/check-desktop-update.mjs check-desktop-update.bat git-commit866.bat
git commit -m "866: kortu efektai v2 - piesinys lieka spalvotas, metalinis remas, atspindziai, blizguciai; pataisytas blend (nebera ruko); desktop atnaujinimo patikros skriptas" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit866.log 2>&1
