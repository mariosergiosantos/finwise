@echo off
setlocal
set COMPOSE_FILE=podman-compose.integration.yml

podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

set INTEGRATION_EXTERNAL_SERVICES=true
set NODE_ENV=test
set RATE_LIMIT_DISABLED=true
set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/admin_integration?schema=public
set REDIS_URL=redis://localhost:6380
set BILLING_SERVICE_URL=http://localhost:8088
set CORE_FINANCE_SERVICE_URL=http://localhost:8088
set ADMIN_JWT_SECRET=integration-admin-jwt-secret-0123456789abcdef
set INTERNAL_JWT_SECRET=integration-internal-jwt-secret-0123456789ab
set ADMIN_PORTAL_ORIGINS=*

call npx prisma db push
call npx jest --config jest.integration.config.js --runInBand %*
set EXITCODE=%ERRORLEVEL%

:down
podman compose -f %COMPOSE_FILE% down -v
exit /b %EXITCODE%
