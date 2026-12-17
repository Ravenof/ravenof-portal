@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts src/data/tutorialLessons/v4/index.ts src/data/tutorialLessons/lessonSeeds.ts src/lib/tutorial2/lessonTypes.ts src/lib/tutorial2/deskText.ts src/components/tutorial2/TutorialDirector.tsx src/components/tutorial2/TutorialOverlay.tsx src/components/tutorial2/TutorialHub.tsx scripts/tutorial-card-names.json scripts/tutorial-v3-check.ts src/lib/version.ts git-commit872.bat
git commit -m "872: mokymai V4 (Naktis pries Varngrada) - visi 8 skyriai be balso: Prologas, Tiltas, Pelkes rukas, Archimago zenklas, Apleista koplycia, Saltis ir liepsna, Sutartis, finalas savo starter kalade (galima pralaimeti ir kartoti); Korvo ir priesu replikos LT ir EN, zonu etiketes, vinjete prie taikinio, prieso portretas is kortos, priverstines ZMK, puolejo ribojimas; tik aktyvios kolekcijos kortos" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit872.log 2>&1
