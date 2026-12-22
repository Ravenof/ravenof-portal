@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git rm -q --ignore-unmatch src/components/digital/ranked/Achievements.tsx src/components/digital/ranked/MatchHistory.tsx src/components/digital/ranked/Rewards.tsx src/components/digital/ranked/SeasonHistory.tsx src/components/digital/ranked/_ui.tsx src/lib/ranked/achievements.ts src/lib/ranked/rewards.ts
git add src/components/digital/ui/useDesktopUi.ts src/components/digital/progression/SeasonPathScreen.tsx src/components/digital/progression/LoginRewardsScreen.tsx src/components/digital/progression/DailyQuestsScreen.tsx src/components/digital/progression/LevelUpCelebration.tsx src/components/digital/profile/AccountLevelScreen.tsx src/components/digital/profile/AchievementsScreen.tsx src/lib/version.ts supabase/pradeti-nauja-sezona-dabar.sql supabase/tests/test_09_start_season_now.mjs scripts/i18n-scan-lt.mjs scripts/i18n-validate.mjs src/components/digital/DigitalHub.tsx src/components/digital/ranked/Leaderboard.tsx src/components/digital/ranked/RankBadge.tsx src/components/digital/ranked/RankedClient.tsx src/components/digital/ranked/RankedResult.tsx src/components/digital/ranked/RankPath.tsx src/components/digital/ranked/RankedLobby.tsx src/components/digital/ranked/RankedLog.tsx src/components/digital/ranked/RankedTop.tsx src/lib/ranked/client.ts src/lib/ranked/rank.ts src/lib/ranked/types.ts src/locales/en/ranked.json src/locales/lt/ranked.json supabase/migrations/20261223_ranked_v2.sql supabase/tests/test_10_ranked_v2.mjs tests/unit/rank.test.ts tools/ravenof-ui-mock-supabase.mjs git-commit921.bat
git commit -m "921: sezono, dovanu, lygiu, pasiekimu ir uzduociu ekranai didesni dideliuose monitoriuose; skriptas naujam 50 lygiu sezonui pradeti dabar; reitingo kova - naujas dizainas, rangu kelias su atlygiais, saugios ribos, pergaliu serija, sezono pabaigos atlygiai, vienas bendras topas be frakciju, sezonas keiciasi pats" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit921.log 2>&1
