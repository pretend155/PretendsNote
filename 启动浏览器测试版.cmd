@echo off
title Pretend's Note Browser Dev
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing development dependencies...
  call npm install
  if errorlevel 1 goto :failed
)

echo Starting the browser test build...
echo Close this window to stop the development server.
call npm run dev -- --host 127.0.0.1 --open
set "APP_EXIT=%ERRORLEVEL%"

echo.
echo Browser test build stopped with code %APP_EXIT%.
pause
exit /b %APP_EXIT%

:failed
echo Dependency installation failed.
pause
exit /b 1
