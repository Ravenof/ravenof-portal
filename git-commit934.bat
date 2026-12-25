@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/ChampionTribute.tsx src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx src/components/tutorial2/TutorialOverlay.tsx src/data/tutorialLessons/v4/chapters.ts src/lib/ui-sound.ts src/lib/version.ts src/locales/lt/battle.json src/locales/en/battle.json tools/run-934.mjs git-commit934.bat
git commit -m "934: naujas cempiono aukojimas - ranka lieka atversta, kortos aukojamos bakstelejimu ir galima atsiimti, cempionas ant savo padaro = auka; mokymu 3 skyrius veda per nauja aukojima" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit934.log 2>&1
