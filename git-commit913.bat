@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/app/admin/users/actions.ts src/app/admin/users/page.tsx src/components/admin/UserDangerButtons.tsx supabase/migrations/20261221c_admin_delete_user.sql src/lib/version.ts git-commit913.bat
git commit -m "913: admin - vartotoju trynimas veikia (rvn_admin_delete_user istrina profili ir auth vartotoja), vartotoju lentele per visa ploti, mygtukai nebenukerpami" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit913.log 2>&1
