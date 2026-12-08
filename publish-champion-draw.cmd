@echo off
setlocal
cd /d "%~dp0"
set "FIREBASE_PROJECT=hawler-hezariz-ea338"
set "FIREBASE_INSTANCE=hawler-hezariz-ea338-default-rtdb"
set "BACKUP_DIR=%TEMP%\shaband-rules-%RANDOM%-%RANDOM%"
mkdir "%BACKUP_DIR%" || exit /b 1
echo Backups: %BACKUP_DIR%
call npx --yes firebase-tools login
if errorlevel 1 goto failed
call npx --yes firebase-tools database:get /.settings/rules --project "%FIREBASE_PROJECT%" --instance "%FIREBASE_INSTANCE%" --output "%BACKUP_DIR%\before.json"
if errorlevel 1 goto failed
node merge-champion-draw.mjs "%BACKUP_DIR%\before.json" "%BACKUP_DIR%\after.json"
if errorlevel 1 goto failed
call npx --yes firebase-tools database:set /.settings/rules "%BACKUP_DIR%\after.json" --project "%FIREBASE_PROJECT%" --instance "%FIREBASE_INSTANCE%"
if errorlevel 1 goto failed
echo Firebase rules published. Backup: %BACKUP_DIR%\before.json
exit /b 0
:failed
echo Stopped. Check the error above. Backup folder: %BACKUP_DIR%
exit /b 1
