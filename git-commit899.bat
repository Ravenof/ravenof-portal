@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/data/tutorialLessons/v4/chapters.ts src/components/digital/WelcomeReward.tsx src/lib/version.ts git-commit899.bat
git commit -m "899: mokymai - c4 pestininkas visada su Magiskuoju skydu, ivadinio komikso metu jokiu ziedu; pasveikinimo dovanos mygtukas is asset" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit899.log 2>&1
