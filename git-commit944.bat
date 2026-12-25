@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add public/arenas/live tools/arenos/live.py src/components/tutorial/ArenaLive.tsx src/components/tutorial/arenaLive.data.ts src/components/tutorial/ArenaBackground.tsx src/lib/digital/graphics.ts src/components/digital/SettingsModal.tsx src/locales/lt/settings.json src/locales/en/settings.json supabase/migrations/20261226_match_range.sql tools/figma-cards-plugin/code.js src/lib/version.ts git-commit943.bat git-commit944.bat
git commit -m "944: gyvos arenos - dega ugnys, mirga sviesa, teka lava, juda vanduo ir rukas visose 21 arenoje; jungiklis nustatymuose; 943: reitinge po 40 s tinka bet koks rangas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit944.log 2>&1
type commit944.log
