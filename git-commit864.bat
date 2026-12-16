@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/avatars/v2 src/lib/version.ts scripts/ikelti-kortu-balsus.mjs scripts/balsu-garsumas.mjs git-commit864.bat
git commit -m "864: visu avataru balsu garsumas suvienodintas (-16 LUFS); kortu balsu garsumo skriptai" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit864.log 2>&1
