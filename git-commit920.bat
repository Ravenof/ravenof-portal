@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add scripts/progression-check.mjs src/components/digital/DigitalHub.tsx src/components/digital/progression/LoginRewardsScreen.tsx src/components/digital/progression/RewardCelebration.tsx src/components/digital/progression/SeasonPathScreen.tsx src/lib/progression/types.ts src/lib/rewards/rewardVisuals.ts src/lib/version.ts src/locales/en/progression.json src/locales/en/rewards.json src/locales/lt/progression.json src/locales/lt/rewards.json supabase/tests/run.mjs tools/ravenof-ui-mock-supabase.mjs src/components/digital/progression/screenStyle.ts supabase/migrations/20261222_season_pass_50.sql supabase/tests/test_07_season50.mjs supabase/tests/test_08_login_month.mjs src/components/digital/progression/kit.tsx src/components/digital/progression/RewardArt.tsx src/components/digital/progression/LevelUpCelebration.tsx src/components/digital/progression/DailyQuestsScreen.tsx src/components/digital/profile/AccountLevelScreen.tsx src/components/digital/profile/AchievementsScreen.tsx src/components/digital/profile/ProfileShell.tsx src/components/digital/ui/desktop-ui.css src/components/tutorial/TutorialGame.tsx src/locales/en/profile.json src/locales/lt/profile.json git-commit920.bat
git commit -m "920: sezono pasas - 50 lygiu, pase tik kosmetika ir kortu efektu rinkiniai, naujas ekranas, naujas sezonas automatiskai kas 90 dienu; prisijungimo dovanos - naujas ekranas, langeliu tiek kiek menesio dienu; paskyros lygiai, pasiekimai, dienos uzduotys ir naujo lygio langas - naujas vienodas dizainas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit920.log 2>&1
