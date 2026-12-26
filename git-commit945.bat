@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add src/components/tutorial/TutorialGame.tsx src/components/tutorial/DesktopBattleLayout.tsx src/components/tutorial/useDesktopLayout.ts src/components/tutorial/desktop-battle.css src/lib/version.ts git-commit945.bat
git commit -m "945: kompiuteryje isskleista ranka dvigubai didesne ir iskaitoma, mygtukas zaidimo stiliumi" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit945.log 2>&1
type commit945.log
