@echo off
rem Majority en local, sans PostgreSQL ni Eternaltwin. Il faut Node.js.
cd /d "%~dp0"
if "%PORT%"=="" set PORT=8080
where npm >nul 2>nul || (echo Node.js est necessaire : https://nodejs.org/ & pause & goto :eof)
if not exist node_modules\vite (call npm install || (pause & goto :eof))
if not exist public\index.html (call npm run build || (pause & goto :eof))
start "" http://localhost:%PORT%/
node tools\solo.mjs
pause
