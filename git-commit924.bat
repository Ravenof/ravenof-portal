@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit924.bat
git commit -m "924: mokymai - kol rodoma skyriaus uzsklanda, veiksmas ir balsas laukia; finale moneta sukasi tada, kai mokytojas apie ja kalba" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit924.log 2>&1
