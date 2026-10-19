FROM node:26-alpine@sha256:6f08a523443ddedf52941874c203475b0ad503e859ad70cb26ab8be9a517dbd5 AS build

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run prisma:generate
RUN npm run build

FROM node:26-alpine@sha256:6f08a523443ddedf52941874c203475b0ad503e859ad70cb26ab8be9a517dbd5 AS release

WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force

COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm run prisma:generate

COPY --from=build /app/build ./build

# prisma/seed.ts nao e compilado (roda via tsx, ver dependencies/tsx acima) e
# importa direto de `../src/lib/prisma` -- a imagem so trazia `build/`, entao
# `npm run seed` falhava com MODULE_NOT_FOUND em qualquer imagem real, tsx
# ausente incluido (achado durante o reteste do pentest 2026-09-26, achado
# I4, 2026-09-27).
COPY --from=build /app/src ./src

EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3005/health || exit 1

# Roda como usuario nao-root embutido na imagem node (uid 1000).
USER node

CMD ["node", "build/src/server.js"]
