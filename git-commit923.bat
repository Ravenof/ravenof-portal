@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/app/digital/layout.tsx apps/desktop/preload.js public/pay.html src/components/digital/shop/AvatarPackPreview.tsx src/components/digital/shop/RubyPacks.tsx src/lib/digital/platform.ts src/lib/digital/webPay.ts src/lib/version.ts src/locales/en/shop.json src/locales/lt/shop.json supabase/functions/create-checkout/index.ts supabase/functions/stripe-webhook/index.ts tools/stripe-setup.mjs tools/ravenof-ui-mock-supabase.mjs stripe-setup.bat build-steam.bat .gitignore git-commit923.bat
git commit -m "923: rubinu pirkimas per Stripe narsykleje ir PC programoje (ne Steam); stripe-setup.bat - prijungimas viena komanda; avataro perziuroje veidas po frazes grizta i ramu; klaidos pranesimo mygtukas meniu visiems zaidejams" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit923.log 2>&1
