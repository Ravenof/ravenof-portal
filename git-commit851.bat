@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261201_card_fixes_zoicas_ciuptuvas.sql src/lib/version.ts src/lib/game/types.ts src/lib/game/effectEngine.ts src/lib/tutorial/engine.ts src/locales/lt/battleLog.json src/locales/en/battleLog.json src/components/admin/GameplayConfigEditor.tsx scripts/simulate-combat-target.ts scripts/simulate-attack-rules-851.ts git-commit851.bat
git commit -m "851: atakos busenos (stun, nuodai ir kt.) tik atakuotam taikiniui - puolant cempiona ar zaideja nebekrenta atsitiktiniam; Rizikuno Zoicso moneta puolant (zalia x2, raudona puse zalos sau); Krakeno ciuptuvas auga, kai zudo Krakenas" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2p52WXEcLzrz9fWNLQ"
git push
git log -1 --oneline
) > commit851.log 2>&1
