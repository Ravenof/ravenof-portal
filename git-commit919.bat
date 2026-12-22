@echo off
cd /d "%~dp0"
set GIT_LITERAL_PATHSPECS=1
taskkill /F /IM git.exe >nul 2>&1
del /f /q ".git\index.lock" >nul 2>&1
(
echo CWD: %CD%
git rev-parse --show-toplevel
git add src/lib/tutorial2/lessonTypes.ts src/components/tutorial/DesktopBattleLayout.tsx src/components/tutorial/TutorialGame.tsx src/components/tutorial2/TutorialDirector.tsx src/data/tutorialLessons/v4/chapters.ts src/data/tutorialLessons/v4/lines.ts src/data/tutorialLessons/v4/voManifest.ts src/locales/lt/onboarding.json src/locales/en/onboarding.json public/tutorial/v4/vo tools/ikelti-cempionu-balsus.mjs src/lib/version.ts git-commit919.bat
git commit -m "919: mokymai - priesas nebepraleidzia savo ejimo (pamoka nebeistringa), naujas zingsnis - rankos isskleidimas telefone ir kompiuteryje su balsu LT ir EN; Lisarijaus replika igarsinta; irankis nauju cempionu balsu ikelimui" -m "Co-Authored-By: Claude <noreply@anthropic.com>"
git push
git log -1 --oneline
) > commit919.log 2>&1
