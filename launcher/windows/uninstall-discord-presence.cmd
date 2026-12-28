@echo off
setlocal
pushd "%~dp0" || (echo Could not open the launcher folder. & if not defined AUTOFISH_NO_PAUSE pause & exit /b 1)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%CD%\discord-presence-setup.ps1" -Action uninstall
set "RC=%ERRORLEVEL%"
popd
echo.
if not defined AUTOFISH_NO_PAUSE pause
exit /b %RC%
