@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/voManifest.ts public/tutorial/v4/vo src/lib/version.ts git-commit893.bat
git commit -m "893: mokymu priesu balsai - Urgokas ir Mara Juodbange (LT ir EN)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit893.log 2>&1
