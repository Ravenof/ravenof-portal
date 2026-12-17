@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/lessonSeeds.ts src/lib/tutorial2/seedRebuild.ts scripts/tutorial-v3-check.ts src/lib/version.ts git-commit873.bat
git commit -m "873: senos mokymu pamokos (V3) isimtos visai - lieka tik naujas nuotykis Naktis pries Varngrada (8 skyriai); ikeliant is kodo senos pamokos paslepiamos" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit873.log 2>&1
