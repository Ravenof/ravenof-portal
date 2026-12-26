@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add src/app/auth/confirm/page.tsx src/app/auth/confirm/ConfirmClient.tsx src/app/reset-password/page.tsx src/components/layout/MobileNav.tsx git-commit949.bat
git commit -m "949: laisku nuorodos per app.ravenof.lt, veikia bet kuriame irenginyje" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit949.log 2>&1
type commit949.log
