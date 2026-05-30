@echo off
setlocal
set COMPOSE_FILE=podman-compose.integration.yml

podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

set INTEGRATION_EXTERNAL_SERVICES=true
set NODE_ENV=test
set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/wealth_integration?schema=public
set JWT_SECRET=integration-jwt-secret-0123456789abcdef
set SERVICE_TOKEN=integration-service-token-0123456789
set CORS_ORIGIN=*

call npx prisma migrate deploy
call npx jest --config jest.integration.config.js --runInBand %*
set EXITCODE=%ERRORLEVEL%

:down
podman compose -f %COMPOSE_FILE% down -v
exit /b %EXITCODE%
