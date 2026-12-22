@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/avatars/v2/korvas public/sw.js src/lib/version.ts git-commit918.bat
git commit -m "918: Korvo avataras - 7 nauji veidai, tas pats zmogus kaip mokymuose ir komikso kadruose; isvalomas senu paveiksleliu kesas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit918.log 2>&1
