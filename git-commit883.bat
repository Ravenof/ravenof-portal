@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/app/admin/card-voices src/app/admin/audio-editor/AudioEditorClient.tsx src/components/admin/adminNav.ts src/lib/game/audioI18n.ts src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx supabase/migrations/20261218b_card_voice_approval.sql src/lib/version.ts git-commit883.bat
git commit -m "883: admin Kortu balsai - iskvietimo frazu tikrinimas ir patvirtinimas (LT/EN), redagavimas per audio redaktoriu su issaugojimu i korta; zaidime groja tik patvirtinti irasai; mokymu 6 skyrius - prakeiksmas dedamas i kalades virsu" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit883.log 2>&1
