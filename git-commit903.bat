@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/PackOpen.tsx src/lib/version.ts git-commit903.bat
git commit -m "903: boosterio atplesimas dideliame ekrane - scena (pakuote, ismetimas, vertimas) didinama pagal ekrano dydi, karusele ir priartinta korta didesnes, pavadinimo juosta po korta (neuzdengia teksto); telefone be pokyciu" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit903.log 2>&1
