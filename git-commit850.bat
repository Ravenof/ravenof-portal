@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261129_avatars_starters_taktike.sql src/lib/version.ts src/lib/game/avatarPacks.ts src/lib/game/avatarSayLines.json src/lib/game/avatarVoManifest.json src/lib/game/avatarVoScript.json src/components/digital/onboarding/StarterDeckOnboarding.tsx src/components/digital/profile/ProfileCosmeticsModal.tsx src/components/tutorial/TutorialGame.tsx public/avatars/v2/samdinys public/avatars/v2/zvalge public/avatars/v2/taktike git-commit850.bat
git commit -m "850: 3 nauji avatarai su balsais - baziniai Samdinys ir Zvalge (pasirenkami pradzioje) ir Taktike kaip 10 paskyros lygio atlygis" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2p52WXEcLzrz9fWNLQ"
git push
git log -1 --oneline
) > commit850.log 2>&1
