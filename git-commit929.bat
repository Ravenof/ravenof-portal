@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add apps/digital/src/ErrorBoundary.tsx apps/digital/src/staleChunk.ts apps/digital/vite.config.ts src/components/digital/NotificationsModal.tsx src/components/digital/PackOpen.tsx src/components/digital/onboarding/StarterDeckOnboarding.tsx src/components/digital/profile/AchievementsScreen.tsx src/components/digital/profile/ProfileCosmeticsModal.tsx src/components/digital/ui/RavenofKit.tsx src/components/tutorial2/TutorialDirector.tsx src/lib/profile/achievementRewards.ts src/lib/version.ts src/locales/en/common.json src/locales/en/profile.json src/locales/lt/common.json src/locales/lt/profile.json supabase/migrations/20261224_korvas_tutorial_reward.sql public/sw.js git-commit929.bat
git commit -m "929: nauji pranesimai su pasiekimu zenklais ir atlygiais; kalades apziura dideliu kortu tinkleliu; kalades pasirinkimo ekranas didesnis, mygtuko tekstas nebelipa ant remo; Korvas atrakinamas tik iveikus mokymus; atplesiamos kortos ryskios nuo pirmo kadro; sena web versija pati persikrauna" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit929.log 2>&1
