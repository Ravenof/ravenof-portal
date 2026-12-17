@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/lib/version.ts git-commit877.bat
git commit -m "877: mokymu izangos kadrai rodomi palaipsniui pagal pasakojima (po viena, pabaigoje du greta), visas paveikslas be karpymo, ramus perejimas vietoj komikso kapojimo" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit877.log 2>&1
