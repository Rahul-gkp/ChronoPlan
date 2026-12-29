@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer, then try again.
  pause
  exit /b 1
)
node scripts/serve-test-lab.mjs
if errorlevel 1 pause
