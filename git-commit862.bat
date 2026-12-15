@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/i18n/core.ts src/lib/settings-sync.ts scripts/ikelti-kortu-balsus.mjs scripts/patikra-balsu-kalba.mjs git-commit862.bat
git commit -m "862: balsu kalba seka UI kalba (pakeitus kalba balsai grizta i Auto) ir persijungia kovos metu; kortu balsu ikelimo skriptai" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit862.log 2>&1
