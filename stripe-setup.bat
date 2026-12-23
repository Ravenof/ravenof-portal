@echo off
rem == Ravenof: Stripe prijungimas (rubinai narsykleje ir PC programoje) ==
rem   stripe-setup.bat          prijungti (klausia Stripe Secret key)
rem   stripe-setup.bat open     atidaryti pirkimus visiems
rem   stripe-setup.bat close    vel tik admin / tester
rem   stripe-setup.bat status
chcp 65001 >nul
cd /d "%~dp0"
node tools\stripe-setup.mjs %*
