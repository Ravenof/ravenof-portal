@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts supabase/migrations/20261218_avatar_names.sql src/components/digital/progression/ChoiceModals.tsx src/components/digital/WelcomeReward.tsx src/lib/version.ts git-commit880.bat
git commit -m "880: avatarai gauna vardus ir titulus (migracija 20261218_avatar_names), mokymu priesai vadinami vardais" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit880.log 2>&1
