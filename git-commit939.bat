@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/admin/GameplayConfigEditor.tsx src/components/tutorial/CardTactile.tsx src/components/tutorial/TutorialGame.tsx src/lib/game/effectEngine.ts src/lib/game/types.ts src/lib/tutorial/championSkillIcons.ts src/lib/tutorial/engine.ts src/locales/en/battle.json src/locales/en/battleLog.json src/locales/lt/battle.json src/locales/lt/battleLog.json tests/unit/cempionai.test.ts tools/cempionai-939.data.mjs tools/cempionai-939.mjs src/lib/cards/gameplayLint.ts src/lib/game/targetResolver.ts src/lib/game/fieldEngine.ts src/lib/tutorial/ai/aiCardRole.ts tests/unit/kortos-939.test.ts tests/fixtures/kortos-939.json tools/kortos-939.mjs tools/kortos-939.data.mjs tools/db-939.mjs tests/unit/coinflip-skill.test.ts src/components/digital/DigitalPvP.tsx src/components/digital/ranked/RankedClient.tsx src/components/digital/ranked/RankedQueue.tsx src/components/digital/tournament/TournamentScreen.tsx src/lib/pvp/link.ts src/lib/ranked/client.ts src/lib/tutorial/dbCard.ts src/locales/en/ranked.json src/locales/lt/ranked.json apps/server/src/index.ts apps/server/src/redact.ts apps/server/build.mjs apps/server/Dockerfile apps/server/docker-compose.yml apps/server/Caddyfile.example apps/server/test/e2e.mjs supabase/migrations/20261225_pvp_integrity.sql supabase/migrations/20261225b_security_lockdown.sql supabase/functions/send-push/index.ts apps/desktop/main.js src/app/login/page.tsx src/app/register/page.tsx src/app/reset-password/page.tsx apps/digital/vite.config.ts .gitignore src/lib/version.ts git-commit939.bat
git commit -m "939: visu cempionu ir 127 kortu efektai pagal korteliu tekstus, keliu taikiniu rinkimas, ejimo pradzios taikini renkasi zaidejas, nebelieka kortu kopiju po mirties; PvP ir reitingo sazininguma tikrina serveris (eile, rezultatai, kalades, privatus kanalas), atnaujintas PvP serveris" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit939.log 2>&1
