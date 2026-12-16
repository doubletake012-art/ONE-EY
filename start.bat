@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from nodejs.org, install it, then double-click this file again.
  start https://nodejs.org
  pause
  exit /b
)
start /b cmd /c "timeout /t 2 >nul & start http://localhost:3000"
echo Photo Wall is running. Do not close this window.
node server.js
pause
