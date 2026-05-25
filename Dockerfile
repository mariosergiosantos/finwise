# Stage 1: Build
FROM node:22-alpine AS build

WORKDIR /app

ARG VITE_API_URL=http://localhost:9000
ENV VITE_API_URL=$VITE_API_URL

# Instala dependencias
COPY package*.json ./
RUN npm install

# Copia o codigo e compila
COPY . .
RUN npm run build

# Stage 2: Serve
FROM nginx:alpine

# Copia a config do nginx
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copia os arquivos estaticos do build anterior
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
