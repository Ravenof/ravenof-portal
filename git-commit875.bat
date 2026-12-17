@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/tutorial/v4 src/components/tutorial2/TutorialOverlay.tsx src/components/tutorial2/TutorialDirector.tsx src/lib/version.ts git-commit875.bat
git commit -m "875: mokymai - kiekvieno skyriaus pradzioje trys komikso kadrai (24 paveiksleliai) po Korvo ir prieso replikomis" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit875.log 2>&1
