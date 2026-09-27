@echo off
setlocal
set COMPOSE_FILE=podman-compose.integration.yml

podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

set INTEGRATION_EXTERNAL_SERVICES=true
set NODE_ENV=integration-test
set RATE_LIMIT_DISABLED=true
set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/billing_integration?schema=public
set REDIS_URL=redis://localhost:6380
set AUTH_SERVICE_URL=http://localhost:8088
set NOTIFICATION_SERVICE_URL=http://localhost:8088
set JWT_SECRET=integration-jwt-secret-0123456789abcdef
set INTERNAL_JWT_SECRET=integration-internal-jwt-secret-0123456789ab
set CORS_ORIGIN=*
set PAYMENTS_ENABLED=false
set PAYMENT_PROVIDER=stripe
set PAYMENT_API_BASE_URL=http://localhost:8088
set PAYMENT_API_KEY=integration-payment-api-key
set PAYMENT_WEBHOOK_SECRET=integration-payment-webhook-secret
set PAYMENT_SUCCESS_URL=http://localhost:8080/settings?checkout=success
set PAYMENT_CANCEL_URL=http://localhost:8080/settings?checkout=cancel

call npx prisma migrate deploy
call npx jest --config jest.integration.config.js --runInBand %*
set EXITCODE=%ERRORLEVEL%

:down
podman compose -f %COMPOSE_FILE% down -v
exit /b %EXITCODE%
