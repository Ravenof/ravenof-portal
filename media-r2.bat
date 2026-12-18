@echo off
rem == Ravenof: media failai -> Cloudflare R2 (web klientui) ==
rem   media-r2.bat         atnaujinti apps/digital/media is Supabase ir ikelti i R2
rem   media-r2.bat --dry   tik parodyti
chcp 65001 >nul
cd /d "%~dp0"
echo CWD: %CD%
if /i not "%1"=="--dry" call npm run media:build
node tools\publish-media-r2.mjs %*
