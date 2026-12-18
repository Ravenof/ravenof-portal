@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add tools/publish-web.mjs tools/publish-media-r2.mjs public/sw.js WEB-KLIENTAS-HANDOFF.md git-commit890.bat
git commit -m "890: web release be Vercel tokeno (vercel login), R2 r2.dev adresas ir paskyros ID numatyti" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit890.log 2>&1
