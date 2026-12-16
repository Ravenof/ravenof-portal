@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261216_card_finishes.sql src/lib/cardFinish.ts src/components/ui/CardFinishLayer.tsx src/components/digital/CardFinishPicker.tsx src/lib/tutorial/engine.ts src/components/tutorial/TutorialGame.tsx src/lib/economy.ts src/components/digital/PackOpen.tsx src/components/digital/DigitalCollection.tsx src/components/digital/DigitalDeckBuilder.tsx src/components/digital/RavenofCardDetailModal.tsx src/components/digital/ShopModal.tsx src/components/digital/SettingsModal.tsx src/lib/gamification/shop.ts src/lib/settings.ts src/lib/version.ts src/locales/lt/collection.json src/locales/en/collection.json src/locales/lt/shop.json src/locales/en/shop.json src/locales/lt/settings.json src/locales/en/settings.json git-commit865.bat
git commit -m "865: kortu efektai (silver, gold, reverse holo, holo, prism) - boosteriai v4, parduotuves rinkiniai uz rubinus, efektas rankoje ir kovos lauke" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit865.log 2>&1
