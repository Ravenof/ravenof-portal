@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial2/TutorialDirector.tsx src/lib/version.ts git-commit915.bat
git commit -m "915: mokymai EN kalba - kortos atpazistamos pagal LT varda (zvalgo nebuvo galima isskviesti, nes isverstas vardas nesutapo su scenarijumi)" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit915.log 2>&1
