@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit930.bat
git commit -m "930: mokymuose ta pati ivykiu eile kaip kovoje - pirma efektas (ZMK skrydis, Kovos suksnis, Paskutinis noras, reakcija), tada zala; mokytojas laukia, kol efektas suvaidins" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit930.log 2>&1
