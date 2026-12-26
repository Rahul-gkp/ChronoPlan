@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -File "%~dp0Start-ChronoPlanScheduler.ps1" %*
if errorlevel 1 (
    echo ChronoPlan launcher stopped with an error. Review the message above.
    pause
)
endlocal
