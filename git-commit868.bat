@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/components/digital/ui/ravenof-ui.css src/locales/lt/battle.json src/locales/en/battle.json src/lib/version.ts git-commit868.bat
git commit -m "868: gebejimu langas - ikona langelio centre, uzrakto tekstas antroje eiluteje, tekstas telpa i mygtuka, platesnis langas" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit868.log 2>&1
