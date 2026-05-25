FROM node:22-alpine AS builder

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db
ENV BILLING_DB_URL=postgresql://postgres:postgres@localhost:5432/build_billing_db

COPY package*.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY prisma ./prisma
COPY prisma.billing.config.ts ./prisma.billing.config.ts

RUN npm run prisma:generate
RUN npm run prisma:generate:billing
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db
ENV BILLING_DB_URL=postgresql://postgres:postgres@localhost:5432/build_billing_db

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/build ./build
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/generated ./build/generated

ENV NODE_ENV=production

EXPOSE 4001

CMD ["node", "build/server.js"]
