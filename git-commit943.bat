@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add supabase/migrations/20261226_match_range.sql tools/figma-cards-plugin/code.js git-commit943.bat
git commit -m "943: po 40 s paieskos reitinge suporuojami bet kokie rangai" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit943.log 2>&1
type commit943.log
