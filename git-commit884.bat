@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/app/admin/card-voices src/app/admin/avatar-voices/AvatarVoicesClient.tsx src/app/admin/audio-editor/AudioEditorClient.tsx src/components/admin/adminNav.ts src/components/admin/GameplayConfigEditor.tsx src/lib/game/audioI18n.ts src/lib/game/avatarVoOverrides.ts src/lib/game/avatarPacks.ts src/lib/game/types.ts src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx supabase/migrations/20261218b_card_voice_approval.sql src/lib/version.ts git-commit884.bat
git commit -m "884: balsu patvirtinimas ir cempionu gebejimams bei avatarams (groja tik patvirtinti, su atsargine kalba); admin Kortu balsai - gebejimu balsai; fraziu tekstai is balso-frazes-frakcijos; + 883 (kortu balsu tikrinimas, 6 skyriaus prakeiksmai)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit884.log 2>&1
