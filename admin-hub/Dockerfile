FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
ARG VITE_ADMIN_API_URL=http://localhost:4001
ENV VITE_ADMIN_API_URL=$VITE_ADMIN_API_URL

RUN npm run build

# Serve (nginx unprivileged: roda como uid 101, sem root)
FROM nginxinc/nginx-unprivileged:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
