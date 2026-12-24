@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/arenas src/components/tutorial/ArenaBackground.tsx src/components/tutorial/fieldArenaUrl.ts src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit926.bat
git commit -m "926: naujos arenos - 8 frakciju, naktine prieplauka ir 12 lauko kortu fonu vienu stiliumi" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit926.log 2>&1
