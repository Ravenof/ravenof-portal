@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/DigitalDeckBuilder.tsx src/lib/version.ts git-commit916.bat
git commit -m "916: kaladziu kureje kalades sarase kortu vardai, perziuroje retumas, tipas ir frakcija rodomi pagal kalba (EN)" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit916.log 2>&1
