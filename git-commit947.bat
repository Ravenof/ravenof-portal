@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add public/digital/icons/seg-season.png src/lib/rewards/rewardVisuals.ts src/lib/version.ts git-commit947.bat
git commit -m "947: nauja sezono XP ikona" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit947.log 2>&1
type commit947.log
