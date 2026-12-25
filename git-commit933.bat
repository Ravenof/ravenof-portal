@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add tools/taisymai-933.mjs tools/run-933.mjs tools/cards-balance.mjs src/lib/game/types.ts src/lib/game/targetResolver.ts src/lib/game/effectEngine.ts src/lib/tutorial/engine.ts src/components/tutorial/TutorialGame.tsx src/components/admin/GameplayConfigEditor.tsx src/lib/version.ts git-commit933.bat
git commit -m "933: Mirties sauksmas pagal teksta (-3 ataka, prikelimas pasirenkant, zala tik padarams), Vethagogo Kalnas skaiciuoja tik demonus, efektai iskviestam padarui laukia pasirinkimo; nauji balsai" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit933.log 2>&1
