@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git rm -q --ignore-unmatch src/components/digital/ui/HorizontalFocusCarousel.tsx
git add apps/digital/src/mediaShim.ts src/app/digital/layout.tsx src/components/digital/ActiveDeckSelectorModal.tsx src/components/digital/active-deck.css src/components/digital/ShopModal.tsx src/components/digital/shop/AvatarPackPreview.tsx src/components/tutorial/BattleLayout.tsx src/components/tutorial/BattleLogList.tsx src/components/tutorial/BattleSidePanel.tsx src/components/tutorial/battle-log.css src/components/tutorial/DesktopBattleLayout.tsx src/components/tutorial/TutorialGame.tsx src/components/ui/CardFinishLayer.tsx src/components/digital/profile/RankArt.tsx src/components/digital/DigitalHub.tsx src/lib/game/botChat.ts src/lib/media/imageRetry.ts src/lib/ranked/bots.ts src/lib/ranked/client.ts src/lib/version.ts src/locales/en/battle.json src/locales/lt/battle.json src/locales/en/battleLogShort.json src/locales/lt/battleLogShort.json src/locales/en/decks.json src/locales/lt/decks.json src/locales/en/shop.json src/locales/lt/shop.json supabase/migrations/20261223b_bot_avatars_v2.sql supabase/tests/test_11_classic_bots.mjs tests/unit/botChat.test.ts tools/ravenof-ui-mock-supabase.mjs git-commit922.bat
git commit -m "922: rangu zenkliukai telpa rato viduje; botai - nauji avatarai, Klasikai 20 atskiru botu, pokalbyje tik atsako; kovos zurnalas ir pokalbis - vienas skydelis su skirtukais; neatsisiustas kortos paveikslas kartojamas; plonesni kortu efektu remeliai telefone; avataro perziura parduotuveje ir kaladziu pasirinkimas pries kova - naujas dizainas" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit922.log 2>&1
