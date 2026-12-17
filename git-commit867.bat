@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/ravenof-ui/champion-skills public/ravenof-ui/achievements src/lib/tutorial/championSkillIcons.ts src/lib/tutorial/engine.ts src/lib/version.ts git-commit867.bat
git commit -m "867: cempionu gebejimu ikonos (23) gebejimu lange vietoj I/II/III, uzrakintu gebejimu tikri pavadinimai; pasiekimu ikonos 63-72" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit867.log 2>&1
