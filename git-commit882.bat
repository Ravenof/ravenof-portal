@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/digital/obFlags.ts src/app/digital/layout.tsx src/components/digital/onboarding/StarterDeckOnboarding.tsx src/components/tutorial2/TutorialHub.tsx src/components/tutorial2/TutorialDirector.tsx src/data/tutorialLessons/v4/chapters.ts src/data/tutorialLessons/v4/index.ts src/locales/lt/onboarding.json src/locales/en/onboarding.json src/lib/version.ts git-commit882.bat
git commit -m "882: naujoko kelias - avataras, mokymai, skrynia (kalades pasirinkimas) pries finala; kol istorija nebaigta ar nepraleista, kiti rezimai uzrakinti; skyriai eina vienas po kito" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit882.log 2>&1
