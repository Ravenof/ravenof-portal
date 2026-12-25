@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/components/tutorial/CardTactile.tsx src/components/tutorial/invalidTarget.ts src/styles/cursors.css src/lib/version.ts src/locales/lt/battle.json src/locales/en/battle.json git-commit935.bat
git commit -m "935: aiskus negalimo taikinio zenklas - renkantis taikini negalimi pritemsta, paspaudus raudonas draudzama zenklas su paaiskinimu, rodykle virs negalimo taikinio pilkeja; portretas visada atsako" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit935.log 2>&1
