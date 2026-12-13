@echo off
setlocal
title BABYLON-60  /  CORTEX
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Profile full -Serve
set "result=%ERRORLEVEL%"
if not "%result%"=="0" echo BABYLON-60 - Instalacion interrumpida. Revisa el error anterior.
if not defined CI pause
exit /b %result%
