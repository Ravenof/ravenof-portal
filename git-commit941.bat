@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add supabase/migrations/20261225c_security_followup.sql git-commit941.bat
git commit -m "941: saugumas - pranesimai, profilio kurimas, renginiu turnyrai, avataru saugykla" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit941.log 2>&1
type commit941.log
