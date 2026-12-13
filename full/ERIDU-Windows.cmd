@echo off
setlocal
"%~dp0.venv\Scripts\python.exe" -I -X utf8 "%~dp0scripts\install_full.py" serve %*
set "result=%ERRORLEVEL%"
if not "%result%"=="0" pause
exit /b %result%
