FROM node:22-alpine AS builder

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db
ENV BILLING_DB_URL=postgresql://postgres:postgres@localhost:5432/build_billing_db

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts

RUN npm run prisma:generate
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db
ENV BILLING_DB_URL=postgresql://postgres:postgres@localhost:5432/build_billing_db

# Instala apenas dependencias de producao (em vez de copiar node_modules com devDeps).
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force

COPY --from=builder /app/build ./build
COPY --from=builder /app/src/generated ./build/generated
COPY --from=builder /app/prisma ./prisma

EXPOSE 4001

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD wget -qO- http://127.0.0.1:4001/health || exit 1

# Roda como usuario nao-root embutido na imagem node (uid 1000).
USER node

CMD ["node", "build/server.js"]
