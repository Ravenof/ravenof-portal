@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts src/locales/lt/onboarding.json src/locales/en/onboarding.json src/lib/version.ts git-commit891.bat
git commit -m "891: mokymu mokytojas pervadintas - Senasis Vilgaudas (Korvas lieka tik zaidejo avataras)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit891.log 2>&1
