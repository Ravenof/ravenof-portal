@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/onboarding/StarterDeckOnboarding.tsx src/components/tutorial2/TutorialHub.tsx src/components/tutorial2/TutorialDirector.tsx src/data/tutorialLessons/v4/chapters.ts src/lib/version.ts git-commit898.bat
git commit -m "898: mokymai - kalade renkama finale po skrynios atplesimo (mokymu viduje), ne pries finala" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit898.log 2>&1
