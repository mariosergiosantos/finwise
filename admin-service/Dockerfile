FROM node:22-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS builder

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts

RUN npm run prisma:generate
RUN npm run build

FROM node:22-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

# Instala apenas dependencias de producao (em vez de copiar node_modules com devDeps).
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force

COPY --from=builder /app/build ./build
COPY --from=builder /app/src/generated ./build/generated
COPY --from=builder /app/prisma ./prisma

# prisma/seed.ts nao e compilado (roda via tsx, ver dependencies/tsx acima) e
# importa direto de `../src/...` -- tanto o client gerado quanto
# `src/lib/admin-seed-guard.ts` -- em vez de `build/...` (usado pelo app
# compilado). Sem este `src` completo na imagem, `npm run seed` falhava com
# MODULE_NOT_FOUND em qualquer imagem real, tsx ausente incluido (achado
# durante o reteste do pentest 2026-09-26, achado I4, 2026-09-27).
COPY --from=builder /app/src ./src

EXPOSE 4001

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD wget -qO- http://127.0.0.1:4001/health || exit 1

# Roda como usuario nao-root embutido na imagem node (uid 1000).
USER node

CMD ["node", "build/server.js"]
