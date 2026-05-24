@echo off
setlocal EnableExtensions

where node >nul 2>nul
if errorlevel 1 (
  echo [FAIL] node nao encontrado em PATH.
  exit /b 1
)

node "%~dp0agent-health.cjs"
exit /b %ERRORLEVEL%
