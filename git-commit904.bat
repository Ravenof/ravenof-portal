@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/version.ts tools/figma-card-sink.mjs tools/figma-cards-plugin/code.js tools/figma-cards-plugin/ui.html ikelti-kortas.bat git-commit904.bat
git commit -m "904: 34 kortos su naujomis iliustracijomis (LT+EN, Figma -> zaidimas); Figma plugin mygtukas Ideti naujas iliustracijas (is store-media/naujos-iliustracijos), sink serveris atiduoda /art; ikelti-kortas.bat" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit904.log 2>&1
