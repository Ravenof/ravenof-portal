@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/tutorial/TutorialGame.tsx src/lib/version.ts git-commit855.bat
git commit -m "855: valdiklis - kortos perziura valdiklio rezime perkelta ant zurnalo (kairysis stulpelis), nebeuzdengia lentos" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2pHPAjywXBXUFzz6Rt"
git push
git log -1 --oneline
) > commit855.log 2>&1
