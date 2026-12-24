@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/tutorial/engine.ts src/lib/game/effectEngine.ts src/lib/game/types.ts src/components/admin/GameplayConfigEditor.tsx src/locales/lt/battleLog.json src/locales/en/battleLog.json src/lib/cosmetics.ts src/lib/tutorial/ai/aiDeckBuilder.ts src/lib/tournament/enabled.ts src/lib/progression/client.ts src/lib/game/matchStats.ts src/lib/digital/unlocks.ts src/lib/game/logGroups.ts src/components/digital/DigitalPvP.tsx src/lib/version.ts git-commit928.bat
git commit -m "928: taikinys renkamas ranka net kai jis vienintelis; artefakto apziura bakstelejus; Amziu skydas sugerta zala gauna pats; Uzdaryti vartai grazina ta padara, kuris sukele reakcija; turnyrai laikinai paslepti; dienos uzduotys skaiciuojamos ir po reitingo kovu; demonu botas turi prakeiksmu sonine kalade; botu avataru remeliai ivairus" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit928.log 2>&1
