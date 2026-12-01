@echo off
setlocal
cd /d "%~dp0" || goto failed

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm must be available on PATH to start the preview.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\vite.cmd" (
  echo Installing project dependencies...
  call npm.cmd ci --legacy-peer-deps --no-audit --no-fund
  if errorlevel 1 goto failed
)

echo Starting the local preview. Press Ctrl+C to stop.
call npm.cmd run dev -- --host 127.0.0.1 --open
if errorlevel 1 goto failed
exit /b 0

:failed
echo The preview could not start. See the error above.
pause
exit /b 1
