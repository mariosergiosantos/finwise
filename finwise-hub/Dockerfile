# Stage 1: Build
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build

WORKDIR /app

ARG VITE_API_URL=http://localhost:9000
ENV VITE_API_URL=$VITE_API_URL
# E-mail de atendimento exibido na tela de Ajuda (opcional: sem ele o cartao de contato some).
ARG VITE_SUPPORT_EMAIL=
ENV VITE_SUPPORT_EMAIL=$VITE_SUPPORT_EMAIL

# Instala dependencias
COPY package*.json ./
RUN npm ci

# Copia o codigo e compila
COPY . .
RUN npm run build

# Stage 2: Serve (nginx unprivileged: roda como uid 101, sem root)
FROM nginxinc/nginx-unprivileged:alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e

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

# SEO (nginx.conf): a URL pública e a permissão de indexar chegam em runtime,
# porque a mesma imagem e promovida de staging para producao. O padrao falha
# fechado: sem SEO_INDEXABLE=true, toda resposta HTML sai com noindex.
COPY html-headers.conf /etc/nginx/html-headers.conf
COPY seo-env.conf.template /etc/nginx/templates/seo-env.conf.template
ENV SITE_URL=http://localhost:8080
ENV SEO_INDEXABLE=false

# Copia os arquivos estaticos do build anterior
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
