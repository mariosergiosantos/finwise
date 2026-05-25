FROM node:22-alpine AS build

WORKDIR /app
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm install --ignore-scripts

COPY . .
RUN npm run prisma:generate
RUN npm run build

FROM node:22-alpine AS release

WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/build_db

COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts

COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm run prisma:generate

COPY --from=build /app/build ./build

EXPOSE 3005

CMD ["node", "build/src/server.js"]
