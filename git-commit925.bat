@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add public/digital/icons/fi-ranked.png public/rules/tokens/mod1.png public/rules/tokens/mod2.png public/rules/tokens/mod3.png public/rules/tokens/mod4.png public/rules/tokens/mod5.png public/rules/tokens/mod6.png public/rules/zones/deck.png public/rules/zones/graveyard.png public/rules/zones/zmk.png src/components/digital/ui/RvnIcon.tsx src/lib/rewards/rewardVisuals.ts src/lib/version.ts git-commit925.bat
git commit -m "925: iskirpti balti fonai - fi-ranked ikona, taisykliu zetonai mod1-6, zonos deck, graveyard, zmk" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit925.log 2>&1
