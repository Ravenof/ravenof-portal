@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/voManifest.ts src/lib/tutorial2/tutorialVoice.ts src/components/tutorial2/TutorialDirector.tsx public/tutorial/v4/vo src/lib/version.ts git-commit892.bat
git commit -m "892: mokymu pasakotojo balsas LT ir EN (16 eiluciu), 6 skyriaus ivardziu pataisa" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit892.log 2>&1
