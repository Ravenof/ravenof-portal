@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261219b_beta_signups.sql supabase/migrations/20261221b_beta_keys.sql src/app/admin/beta/page.tsx src/app/admin/beta/BetaAdminClient.tsx src/components/admin/adminNav.ts src/components/digital/BetaGate.tsx src/app/digital/layout.tsx src/locales/lt/common.json src/locales/en/common.json src/lib/version.ts git-commit908.bat
git commit -m "908: uzdaros beta uzraktas - narsykleje ir Android zaisti gali tik admin, tester ir aktyvave prieigos rakta (CD key); /admin/beta: registracijos, Suteikti rakta (sukuria ir atidaro laiska), atsaukimas, raktai be registracijos, uzrakto jungiklis; migracijos 20261219b_beta_signups + 20261221b_beta_keys" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit908.log 2>&1
