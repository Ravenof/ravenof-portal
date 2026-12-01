@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add supabase/migrations/20261201b_storage_refs.sql supabase/migrations/20261201c_remove_videos.sql tools/storage-cleanup.mjs run-storage-cleanup.bat git-commit852.bat
git commit -m "852: Supabase Storage valymo irankis (nenaudojami media failai ir seni OTA bundle'ai), dry-run pagal nutylejima; video intarpu nuorodos isimamos is DB" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2p52WXEcLzrz9fWNLQ"
git push
git log -1 --oneline
) > commit852.log 2>&1
