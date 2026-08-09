@echo off
title Pretend's Note Desktop Dev
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing development dependencies...
  call npm install
  if errorlevel 1 goto :failed
)

set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
echo Starting Pretend's Note desktop test build...
echo The first Rust build can take a while. Please keep this window open.
echo.
call npm run desktop
set "APP_EXIT=%ERRORLEVEL%"

echo.
if not "%APP_EXIT%"=="0" (
  echo Pretend's Note exited with error code %APP_EXIT%.
) else (
  echo Pretend's Note has stopped normally.
)
echo Press any key to close this window.
pause >nul
exit /b %APP_EXIT%

:failed
echo.
echo Failed to install or start the development build.
echo Copy the error above and send it to the developer.
pause
exit /b 1
