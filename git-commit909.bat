@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/middleware.ts src/app/digital/auth/callback/page.tsx supabase/migrations/20261221_nekronautas_shop.sql src/components/digital/progression/ChoiceModals.tsx src/components/digital/progression/LoginRewardsScreen.tsx src/lib/version.ts git-commit909.bat
git commit -m "909: pakuotes pasirinkimo langas kompiuteryje - pakuotes vaizdas visas; Nekronauto avataro irasas cosmetics lenteleje (migracija pataisyta); prisijungimo dovanos kompiuteryje - didesnes ikonos langelio centre, busena nebenukerpama; Google prisijungimas grizta i zaidima, ne i portalo pradzia" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit909.log 2>&1
