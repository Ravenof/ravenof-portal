@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Reikia dvieju dalyku is Supabase Dashboard - Project Settings - API:
echo   1) Project URL arba project ref
echo   2) service_role (secret) raktas
echo.
set /p SUPABASE_URL=Iklijuok Project URL ir Enter: 
set /p SUPABASE_SERVICE_ROLE_KEY=Iklijuok service_role rakta ir Enter: 
set VID=
set /p V=Trinti ir VISUS video failus (ju zaidime nebebus)? (Y/N): 
if /I "%V%"=="Y" set VID=--delete-videos
echo.
echo === DRY-RUN (nieko netrina, tik parodo) ===
node tools/storage-cleanup.mjs %VID% > storage-cleanup.log 2>&1
type storage-cleanup.log
echo.
echo Ataskaita issaugota: storage-cleanup.log
set /p GO=Ar TRINTI is tikruju (neatsaukiama)? (Y/N): 
if /I "%GO%"=="Y" (
  node tools/storage-cleanup.mjs --fix %VID%
) else (
  echo Praleista. Nieko neistrinta.
)
echo.
pause
