# Stage 1: Build
# node:22-alpine
FROM node@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS build

WORKDIR /app

ARG VITE_API_URL=http://localhost:9000
ENV VITE_API_URL=$VITE_API_URL

# Instala dependencias
COPY package*.json ./
RUN npm ci

# Copia o codigo e compila
COPY . .
RUN npm run build

# Stage 2: Serve (nginx unprivileged: roda como uid 101, sem root)
# nginxinc/nginx-unprivileged:alpine
FROM nginxinc/nginx-unprivileged@sha256:6a23acdfca2b9cfbcec61419e3f1426bcbedb91362f2f19306a8567423bb4612

# Copia a config do nginx e o snippet de cabecalhos de seguranca (achado 8)
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/security-headers.conf

# Copia os arquivos estaticos do build anterior
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
