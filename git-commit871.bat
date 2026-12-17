@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/components/tutorial/DesktopBattleLayout.tsx src/components/tutorial/BattleLayout.tsx src/components/tutorial/useDesktopLayout.ts src/app/digital/layout.tsx src/lib/version.ts git-commit871.bat
git commit -m "871: plansete = telefono isdestymas ir valdymas su padidintais dydziais (kortos, ranka, kruveles, mygtukai); dokumento slinkimo uzrakinimas visoje programoje" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit871.log 2>&1
