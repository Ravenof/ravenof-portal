@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/onboarding/StarterDeckOnboarding.tsx src/app/digital/layout.tsx src/components/tutorial/useDesktopLayout.ts src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit869.bat
git commit -m "869: kalades pasirinkimo mygtukas plecias pagal teksta (tekstas nebeislenda uz remelio); formato perjungiklis isimtas is pagrindinio meniu; plansetese kova naudoja didelio ekrano isdestyma" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit869.log 2>&1
