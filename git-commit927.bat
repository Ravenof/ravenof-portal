@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/digital/icons/fi-academy.png public/digital/icons/fi-gifts.png public/digital/icons/fi-bell.png public/digital/icons/fi-pve.png public/digital/icons/fi-ranked.png src/components/digital/ui/RvnIcon.tsx src/lib/rewards/rewardVisuals.ts src/lib/version.ts git-commit927.bat
git commit -m "927: perpiestos 5 ikonos - fi-academy, fi-gifts, fi-bell, fi-pve, fi-ranked" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit927.log 2>&1
