@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/app/digital/layout.tsx src/components/digital/FpsMeter.tsx src/components/digital/PackOpen.tsx src/components/digital/SettingsModal.tsx src/components/digital/shop/AvatarPackPreview.tsx src/components/tutorial/BattleFxLayer.tsx src/components/tutorial/CardStatusVfxLayer.tsx src/components/tutorial/ChampionTribute.tsx src/components/tutorial/ReactionChainLayer.tsx src/components/tutorial/SceneFxLayer.tsx src/components/tutorial/SummonBurst.tsx src/lib/digital/graphics.ts src/lib/game/avatarAudio.ts src/lib/game/cinematics.ts src/lib/game/comicStage.ts src/lib/game/fxStage.ts src/lib/game/statusVfx.ts src/lib/game/tactile.ts src/lib/game/voiceManager.ts src/lib/settings.ts src/lib/tutorial2/tutorialVoice.ts src/locales/en/settings.json src/locales/lt/settings.json  src/lib/version.ts git-commit937.bat
git commit -m "937: nustatymai su skirtukais (Grafika, Garsas, Kova, Sasaja, Turinys, Paskyra), grafikos kokybes lygiai siam irenginiui, balsu garsumas, FPS; Maziau judesio veikia visiems kovos efektams" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit937.log 2>&1
