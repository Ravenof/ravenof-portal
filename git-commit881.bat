@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/tutorial/v4 src/components/tutorial2/TutorialDirector.tsx src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/chapters.ts supabase/migrations/20261218_avatar_names.sql src/lib/version.ts git-commit881.bat
git commit -m "881: mokymu izangos kadrai su avatarais (9 nauji: kapitone, giedotoja, teisejas, ziniuone, ragana)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit881.log 2>&1
