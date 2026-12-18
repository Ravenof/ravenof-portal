@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/components/tutorial/TutorialGame.tsx src/lib/tutorial2/lessonTypes.ts src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts src/components/digital/progression/ChoiceModals.tsx src/components/digital/WelcomeReward.tsx src/locales/lt/progression.json src/lib/version.ts git-commit879.bat
git commit -m "879: pradzios dovana - sidabras (LT/EN uzrasai); kortos pasirinkimas telefone - didinimo mygtukas vietoj nepilno teksto; + 878 pakeitimai (mokymu avatarai, reakcija, pasirinkimo langai)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit879.log 2>&1
