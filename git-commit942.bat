@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add src/components/digital/ranked/RankedQueue.tsx src/components/digital/ranked/MatchFound.tsx supabase/migrations/20261225c_security_followup.sql src/lib/version.ts git-commit941.bat git-commit942.bat
git commit -m "942: reitingo paieskos laikmatis nebeprasideda is naujo paspaudus mygtuka, zaidejas nebeiskrenta is eiles; 941 saugumo migracija" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit942.log 2>&1
type commit942.log
