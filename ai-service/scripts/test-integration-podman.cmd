@echo off
setlocal
set COMPOSE_FILE=podman-compose.integration.yml

podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

set INTEGRATION_EXTERNAL_SERVICES=true
set NODE_ENV=integration-test
set RATE_LIMIT_DISABLED=true
set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/ai_integration?schema=public
set REDIS_URL=redis://localhost:6380
set AUTH_SERVICE_URL=http://localhost:8088
set BILLING_SERVICE_URL=http://localhost:8088
set CORE_FINANCE_SERVICE_URL=http://localhost:8088
set OLLAMA_HOST=http://localhost:8088
set OLLAMA_MODEL=llama3
set AI_PROVIDERS=ollama
set GEMINI_API_KEY=integration-gemini-placeholder
set JWT_SECRET=integration-jwt-secret-0123456789abcdef
set INTERNAL_JWT_SECRET=integration-internal-jwt-secret-0123456789ab
set CORS_ORIGIN=*

call npx prisma migrate deploy
call npx jest --config jest.integration.config.js --runInBand %*
set EXITCODE=%ERRORLEVEL%

:down
podman compose -f %COMPOSE_FILE% down -v
exit /b %EXITCODE%
