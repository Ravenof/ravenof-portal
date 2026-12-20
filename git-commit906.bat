@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261221_nekronautas_shop.sql src/lib/digital/cosmeticsStore.ts tests/unit/cosmetics.test.ts src/lib/version.ts git-commit906.bat
git commit -m "906: Nekronautas (Morvydas) i parduotuve - epic, 500 rubinu; numatytasis avataras dabar av_samdinys; kas Nekronauta jau naudojo - gauna ji i nuosavybe" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit906.log 2>&1
