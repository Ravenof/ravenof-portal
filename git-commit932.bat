@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add tools/balance/932.json tools/cards-balance.mjs tools/run-balance.mjs tools/figma-card-sink.mjs tools/figma-cards-plugin/code.js tools/figma-cards-plugin/ui.html src/lib/version.ts git-commit932.bat
git commit -m "932: kortu balansas - 81 kortos nauja kaina, 15 is ju pakeisti statai arba efektas (LT ir EN); Figma plugino mygtukas Balanso pakeitimai ir irankis cards-balance su atsargine kopija" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit932.log 2>&1
