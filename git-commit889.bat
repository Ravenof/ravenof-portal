@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/digital/platform.ts src/lib/digital/webPay.ts src/components/digital/shop/RubyPacks.tsx src/locales/lt/common.json src/locales/en/common.json src/locales/lt/shop.json src/locales/en/shop.json apps/digital/src/WebShell.tsx apps/digital/src/main.tsx apps/digital/src/mediaShim.ts apps/digital/vite.config.ts public/sw.js supabase/migrations/20261219_stripe_web_purchases.sql supabase/functions/create-checkout/index.ts supabase/functions/stripe-webhook/index.ts tools/publish-web.mjs tools/publish-media-r2.mjs tools/stripe-setup.mjs web-release.bat media-r2.bat src/app/admin/purchases/page.tsx src/components/admin/adminNav.ts .gitignore src/lib/version.ts WEB-KLIENTAS-HANDOFF.md git-commit889.bat
git commit -m "889: web klientas play.ravenof.lt (fullscreen, iPhone gidas, R2 media) ir Stripe rubinu pirkimai" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit889.log 2>&1
