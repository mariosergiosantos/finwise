FROM node:26-alpine@sha256:6f08a523443ddedf52941874c203475b0ad503e859ad70cb26ab8be9a517dbd5 AS builder

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm run prisma:generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ─── Runtime Stage ────────────────────────────────────────────────────────────

FROM node:26-alpine@sha256:6f08a523443ddedf52941874c203475b0ad503e859ad70cb26ab8be9a517dbd5 AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force

COPY --from=builder /app/build ./build
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm run prisma:generate

EXPOSE 3004

# /health sonda os provedores de IA e pode ser lento; timeout/start-period folgados.
HEALTHCHECK --interval=30s --timeout=20s --start-period=40s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3004/health || exit 1

# Roda como usuario nao-root embutido na imagem node (uid 1000).
USER node

CMD ["node", "build/server.js"]
