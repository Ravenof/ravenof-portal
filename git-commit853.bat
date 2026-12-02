@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/gamepad/core.ts src/lib/gamepad/spatial.ts src/lib/gamepad/battleBridge.ts src/components/digital/gamepad/GamepadLayer.tsx src/components/digital/gamepad/PadGlyph.tsx src/components/digital/gamepad/dom.ts
git add src/components/tutorial/TutorialGame.tsx src/components/digital/SettingsModal.tsx src/components/digital/ui/RavenofKit.tsx src/components/digital/DigitalCollection.tsx src/app/digital/layout.tsx
git add src/locales/lt/common.json src/locales/en/common.json src/locales/lt/settings.json src/locales/en/settings.json tests/unit/gamepad.test.ts src/lib/version.ts git-commit853.bat
git add android-src/MainActivity.java
git add android/app/src/main/java/app/ravenof/game/MainActivity.java
git commit -m "853: valdiklio (gamepad) palaikymas perrasytas - kova per battleBridge (tie patys veiksmai kaip pele), taikiniu rezimas, fokuso grazinimas, dinamines uzuominos ir zenkliukai Xbox/PlayStation, LB/RB/LT/RT/Start/Select, zenklu stiliaus nustatymas, Android atsarginiu klavisu stabdymas" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2pHPAjywXBXUFzz6Rt"
git push
git log -1 --oneline
git status --short src/lib/gamepad src/components/digital/gamepad
) > commit853.log 2>&1
