@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
git add tools/publish-web.mjs src/components/digital/onboarding/DigitalAuthScreen.tsx src/locales/lt/auth.json src/locales/en/auth.json src/lib/version.ts git-commit948.bat
git commit -m "948: media is media.ravenof.lt, el. pasto patvirtinimas grazina i zaidima" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit948.log 2>&1
type commit948.log
