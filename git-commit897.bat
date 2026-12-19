@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/lib/tutorial2/lessonTypes.ts src/data/tutorialLessons/v4/chapters.ts src/app/digital/layout.tsx src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit897.bat
git commit -m "897: mokymai - Istrigo? Testi pritaiko laukiama rezultata (taikinys krenta), c1 saugiklis Drakslys; web telefone pilnas ekranas ir gulscias uzraktas per pointerup" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit897.log 2>&1
