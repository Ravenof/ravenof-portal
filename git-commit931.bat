@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx src/components/digital/ui/NoBrowserMenu.ts src/app/digital/layout.tsx src/lib/version.ts git-commit931.bat
git commit -m "931: narsykles desinio klaviso meniu zaidime neberodomas; antras desinys paspaudimas uzdaro kortos perziura; mokymuose rodoma veiksma galima daryti nelaukiant teksto - replika praleidziama; reakcijos korta atverciama su paveikslu, zustantys padarai stovi lauke, kol atskrenda burto efektas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit931.log 2>&1
