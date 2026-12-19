@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/tutorial/v4/c2-a.webp scripts/tutorial-card-names.json src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx src/components/tutorial2/TutorialOverlay.tsx src/data/tutorialLessons/v4/chapters.ts src/data/tutorialLessons/v4/lines.ts src/lib/rewards/rewardVisuals.ts src/lib/tutorial2/lessonTypes.ts src/locales/en/progression.json src/locales/lt/progression.json src/lib/game/cineBusy.ts src/lib/tutorial2/flyCard.ts src/lib/version.ts git-commit901.bat
git commit -m "901: mokymu perejimo pataisos - pauzes po veiksmu, komikso laukimas, reakcija Liepsnos liezuviai, prakeiksmo skrydis i kalade, ranka issklesta, pasakotojas be veido, atlygiu ikonos" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit901.log 2>&1
