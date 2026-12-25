@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/MoreScreen.tsx src/lib/digital/native.ts src/lib/version.ts src/locales/lt/more.json src/locales/en/more.json git-commit936.bat
git commit -m "936: naujas ekranas Daugiau - busenos plyteles su atsiimamais atlygiais, be pasikartojanciu nustatymu; Iseiti veikia PC programoje, narsykleje nerodomas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit936.log 2>&1
