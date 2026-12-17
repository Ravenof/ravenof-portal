@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/tutorial/v4 src/lib/game/comicStage.ts src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts src/components/tutorial2/TutorialOverlay.tsx src/components/tutorial2/TutorialDirector.tsx src/lib/version.ts git-commit875.bat git-commit876.bat
git commit -m "876: mokymu izanga kaip legendinio iskvietimo komiksas (kadrai trenkiasi ir lieka, kol skaitomos replikos), pasakotojo izangos kiekvienam skyriui, skyriaus pavadinimo kortele pries kova, aiskinamieji zingsniai nebepersoka patys; V4 scenarijus imamas is kodo" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit876.log 2>&1
