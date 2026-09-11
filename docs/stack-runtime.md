# Stack Runtime

Comandos operacionais atualizados para o monorepo `financas`.

## Subir tudo de uma vez (recomendado)

O script `scripts/start-stack.ps1` sobe a infra, aguarda Postgres/Redis ficarem
saudaveis e entao sobe cada microservico e frontend na ordem de dependencia:

```powershell
.\scripts\start-stack.ps1            # sobe tudo em background
.\scripts\start-stack.ps1 -Build     # forca rebuild das imagens
.\scripts\start-stack.ps1 -Down      # derruba tudo na ordem inversa
```

As secoes abaixo descrevem os comandos individuais por tras do script.

## Infra raiz

Subir infraestrutura compartilhada e gateway:

```bash
podman compose -f docker/docker-compose.yml up -d
```

Isso sobe:

- PostgreSQL compartilhado em `financas-postgres`
- Redis compartilhado em `financas-redis`
- Gateway Nginx em `http://localhost:9000`
- Mailpit (catcher de e-mail local) em `financas-mailpit` — SMTP em `localhost:1025`, UI web em
  `http://localhost:8025`. O `notification-service` envia todo e-mail transacional (boas-vindas, troca
  de plano, pagamento, orcamento estourado, meta atingida) para ca em vez de uma caixa real.

## Aplicacoes via compose local

Cada projeto agora sobe apenas a propria aplicacao.

```bash
podman compose -f auth-service/docker-compose.yml up -d
podman compose -f billing-service/docker-compose.yml up -d
podman compose -f core-finance-service/docker-compose.yml up -d
podman compose -f wealth-service/docker-compose.yml up -d
podman compose -f ai-service/docker-compose.yml up -d
podman compose -f admin-service/docker-compose.yml up -d
podman compose -f backend/docker-compose.yml up -d
podman compose -f finwise-hub/docker-compose.yml up -d
```

## Aplicacoes via npm run dev

Se preferir desenvolvimento no host:

```bash
cd auth-service && npm run dev
cd billing-service && npm run dev
cd core-finance-service && npm run dev
cd wealth-service && npm run dev
cd ai-service && npm run dev
cd admin-service && npm run dev
cd backend && npm run dev
cd finwise-hub && npm run dev
```

Nesse modo, os `.env.example` mantem valores `localhost` como referencia base.

## Endpoints esperados

- `http://localhost:3001/health` - auth-service
- `http://localhost:3002/health` - core-finance-service
- `http://localhost:3003/health` - billing-service
- `http://localhost:3004/health` - ai-service
- `http://localhost:3005/health` - wealth-service
- `http://localhost:3333/health` - backend
- `http://localhost:9000/health` - nginx gateway
- `http://localhost:8080` - finwise-hub

## Regras de roteamento atuais

- O frontend deve preferir `VITE_API_URL=http://localhost:9000`
- O gateway envia `/auth/*` e `/me/*` para `auth-service`
- Rotas migradas continuam indo para os microservicos definidos no `nginx.conf`
- O restante faz fallback para o monolito em `backend`

## Parada rapida

Infra raiz:

```bash
podman compose -f docker/docker-compose.yml stop
```

Servicos individuais:

```bash
podman compose -f auth-service/docker-compose.yml stop
podman compose -f billing-service/docker-compose.yml stop
podman compose -f core-finance-service/docker-compose.yml stop
podman compose -f wealth-service/docker-compose.yml stop
podman compose -f ai-service/docker-compose.yml stop
podman compose -f admin-service/docker-compose.yml stop
podman compose -f backend/docker-compose.yml stop
podman compose -f finwise-hub/docker-compose.yml stop
```
