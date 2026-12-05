@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/components/admin/adminNav.ts src/components/admin/AdminShell.tsx src/app/admin/layout.tsx src/app/admin/page.tsx src/app/admin/audio-editor/page.tsx src/app/admin/audio-editor/AudioEditorClient.tsx public/vendor/lame.min.js git-commit859.bat
git commit -m "859: admin su soniniu meniu ir paieska, nauja apzvalga, audio redaktorius (kirpimas narsykleje, MP3 eksportas)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01MA1F2oYWU2WAsACmgeB9Ak"
git push
git log -1 --oneline
) > commit859.log 2>&1
