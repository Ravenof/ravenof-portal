@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add src/locales/lt/auth.json src/locales/en/auth.json src/app/community-decks/page.tsx src/app/admin/achievements/page.tsx src/app/admin/users/page.tsx src/app/admin/errors/page.tsx src/app/admin/errors/actions.ts src/app/users src/app/digital/layout.tsx src/app/me/page.tsx src/lib/settings-sync.ts src/lib/offline/warm.ts src/lib/economy.ts src/lib/version.ts src/lib/digital/myProfile.ts src/lib/digital/bugReport.ts src/lib/digital/accountStore.ts src/lib/digital/iap.ts src/types/index.ts src/components/admin/adminNav.ts src/components/digital/BanGate.tsx src/components/digital/onboarding/DigitalAuthScreen.tsx apps/digital/src/ErrorBoundary.tsx supabase/functions/verify-receipt/index.ts supabase/migrations/20261226b_ban_errors_refunds.sql supabase/migrations/20270115_profile_privacy.sql src/components/tutorial/TutorialGame.tsx src/components/tutorial/DesktopBattleLayout.tsx src/components/tutorial/useDesktopLayout.ts src/components/tutorial/desktop-battle.css tsconfig.json git-commit945.bat git-commit946.bat
git commit -m "946: uzblokuoti zaidejai nebegali zaisti, automatinis klaidu rinkimas (/admin/errors), Google Play grazinimai atima rubinus, savo paskyra per funkcija; 945: didesne isskleista ranka kompiuteryje" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit946.log 2>&1
type commit946.log
