@echo off
rem Delega ao runner da raiz (portas proprias por servico; .env.integration lido linha a linha).
rem Argumentos extras vao para o Jest.
node "%~dp0..\..\scripts\test-integration-all.mjs" --only core-finance-service -- %*
exit /b %ERRORLEVEL%
