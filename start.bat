@echo off
rem Starts the helper of Tab to Discord. Double-click it, and leave the window open while you play music.
title Tab to Discord
cd /d "%~dp0"

if not exist "helper\main.js" (
  echo Please unzip the whole folder first: right-click the zip file and choose "Extract All".
  echo Then double-click start.bat in the new folder.
  pause
  exit /b 1
)
set "NODE=node"
if exist "runtime\node.exe" set "NODE=runtime\node.exe"
if "%NODE%"=="node" where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Get the LTS version from https://nodejs.org, install it, and start this again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First start: getting the parts it needs. This takes about a minute.
  call npm ci --omit=dev --ignore-scripts --no-fund --no-audit
  if errorlevel 1 (
    echo That did not work. Is the internet on? Then start this again.
    pause
    exit /b 1
  )
)
"%NODE%" helper\main.js %*
pause
