@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts src/data/tutorialLessons/v4/voManifest.ts src/components/tutorial2/TutorialOverlay.tsx src/components/digital/onboarding/OAuthButtons.tsx src/lib/digital/oauth.ts src/locales/lt/auth.json src/locales/en/auth.json src/locales/lt/onboarding.json src/locales/en/onboarding.json public/tutorial/v4/vo src/lib/version.ts git-commit917.bat
git commit -m "917: mokymu mokytojas vel Korvas (avataro veidas ir balsas), visi mokymu balsai LT ir EN, isimtas Facebook prisijungimas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit917.log 2>&1
