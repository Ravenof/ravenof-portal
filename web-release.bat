@echo off
rem == Ravenof: web kliento (play.ravenof.lt) isleidimas ==
rem   web-release.bat beta      build + https://beta.play.ravenof.lt (testeriams)
rem   web-release.bat prod      paskutinis beta -> https://play.ravenof.lt
rem   web-release.bat rollback  play.ravenof.lt -> ankstesnis prod
rem   web-release.bat status
chcp 65001 >nul
cd /d "%~dp0"
echo CWD: %CD%
node tools\publish-web.mjs %*
