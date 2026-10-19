# Stage 1: Build
FROM node:26-alpine@sha256:6f08a523443ddedf52941874c203475b0ad503e859ad70cb26ab8be9a517dbd5 AS build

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
FROM nginxinc/nginx-unprivileged:alpine@sha256:6a23acdfca2b9cfbcec61419e3f1426bcbedb91362f2f19306a8567423bb4612

# Copia a config do nginx e o snippet de cabecalhos de seguranca (achado 8)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# O snippet de cabecalhos e um template: o proprio entrypoint da imagem
# (envsubst em /docker-entrypoint.d/) o processa no start do container,
# porque a CSP precisa da origem da API do container de dev, que e
# cross-origin (revisao final do pentest 2026-09-26, achado I2). A saida
# vai para /etc/nginx (nao /etc/nginx/conf.d, o default do entrypoint) para
# bater com o `include` em nginx.conf.
COPY security-headers.conf.template /etc/nginx/templates/security-headers.conf.template
ENV NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx
ENV CSP_EXTRA_CONNECT_SRC=""

# Copia os arquivos estaticos do build anterior
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
