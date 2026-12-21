@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/PackOpen.tsx src/components/digital/DailyDealModal.tsx src/lib/version.ts git-commit914.bat
git commit -m "914: pakuociu atidaryme ir dienos pasiulyme kortos retumas rodomas pagal kalba (EN - Legendary, ne Legendinis)" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit914.log 2>&1
