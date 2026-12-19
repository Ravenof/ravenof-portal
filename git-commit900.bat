@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/profile/ProfileOverviewScreen.tsx src/lib/version.ts git-commit900.bat
git commit -m "900: profilis - vardo keitimo mygtukas ir telefono (kompaktiskame) vaizde" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit900.log 2>&1
