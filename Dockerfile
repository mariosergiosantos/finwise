# Stage 1: Build
FROM node:22-alpine AS build

WORKDIR /app

# Instala dependências antes para aproveitar o cache do Docker
COPY package*.json ./
RUN npm install

# Copia o restante do código e compila
COPY . .
RUN npm run build

# Stage 2: Run
FROM node:22-alpine AS release

WORKDIR /app

# Configura variáveisl de ambiente padrão
ENV NODE_ENV=production

# Copia dependências necessárias e arquivos compilados
COPY package*.json ./
RUN npm install --omit=dev

# Copia o build do estágio anterior
COPY --from=build /app/build ./build

# Expondo a porta padrão da aplicação
EXPOSE 3333

# Comando de inicialização
CMD ["npm", "start"]
