@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/digital/gamepad/GamepadLayer.tsx src/lib/gamepad/battleBridge.ts src/components/tutorial/TutorialGame.tsx src/locales/lt/common.json src/locales/en/common.json src/lib/version.ts git-commit856.bat
git commit -m "856: valdiklis - kovos navigacija eilemis (ranka, savi, priesai, herbas) su atmintimi, LB ranka per suzaidziamas kortas, RB lenta per galincius pulti padarus, taikiniu perjungimas kairen-desinen ir LB-RB" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2pHPAjywXBXUFzz6Rt"
git push
git log -1 --oneline
) > commit856.log 2>&1
