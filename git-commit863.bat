@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/version.ts git-commit863.bat
git commit -m "863: APP_VERSION 863 (release su 859-862)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit863.log 2>&1
