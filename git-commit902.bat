@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit902.bat
git commit -m "902: kovos FX - sunaikinimas laukia zalos skrydzio smugio (korta nebesubyra anksciau, nei atskrenda zaibas / ugnies kamuolys), Paskutinio noro efektai prasideda po mirtino smugio" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit902.log 2>&1
