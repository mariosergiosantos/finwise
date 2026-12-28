# FinWise

Aplicação web de finanças pessoais e familiares. O FinWise reúne contas, cartões, orçamentos, metas
e patrimônio em um só lugar, importa os lançamentos do banco (por arquivo ou Open Finance) e usa IA
para categorizar gastos, gerar insights e responder perguntas sobre os seus dados.

Este repositório é um monorepo com dois frontends (o app do usuário e o painel administrativo) e
seis microsserviços.

## Principais funcionalidades

**Dia a dia**

- **Visão geral:** receitas, despesas e fluxo de caixa do mês, com insights da IA.
- **Transações:** filtros, lançamentos recorrentes e parcelados, exportação em CSV.
- **Contas e cartões:** saldo por instituição, ciclo e fatura do cartão, conciliação de fatura.
- **Importação:** faturas e extratos em CSV ou PDF, com revisão antes de confirmar.
- **Open Finance:** sincronização de contas, cartões, investimentos e empréstimos via Pluggy.

**Planejamento e patrimônio**

- **Orçamentos** por categoria e **metas** com aportes.
- **Análise:** plano de divisão da renda (50-30-20 ou personalizado) e assinaturas detectadas.
- **Investimentos e financiamentos**.

**Inteligência artificial**

- **Categorização automática**, que aprende com as correções do usuário.
- **Assistente:** chat em linguagem natural sobre os próprios dados. Os números são calculados pelo
  código; a IA escolhe as consultas e redige a resposta.

**Conta e administração**

- **Planos** Gratuito, Pro e Família, com teste grátis e visão familiar dos dados.
- **LGPD:** consentimentos, exportação dos dados e exclusão da conta.
- **Painel administrativo:** usuários, planos, cupons, promoções, categorias padrão e auditoria.

## Arquitetura

```text
finwise-hub (:8080) ──> Gateway Nginx (:9000) ──> auth, billing, core-finance e ai-service
admin-hub   (:8081) ──> admin-service (:4001) ──> auth, billing e core-finance (HTTP interno)
serviços ──> Redis Streams ──> notification-service ──> e-mail (SMTP)
```

| Projeto | Porta | Responsabilidade |
|---|---|---|
| [`finwise-hub`](finwise-hub/) | 8080 | App do usuário (React 18) |
| [`admin-hub`](admin-hub/) | 8081 | Painel administrativo (React 19) |
| [`auth-service`](auth-service/) | 3001 | Autenticação, perfil e LGPD |
| [`core-finance-service`](core-finance-service/) | 3002 | Transações, contas, orçamentos, metas, análises, patrimônio e Open Finance |
| [`billing-service`](billing-service/) | 3003 | Planos, assinaturas e pagamentos |
| [`ai-service`](ai-service/) | 3004 | Categorização, insights e chat |
| [`notification-service`](notification-service/) | 3006 | Envio de notificações |
| [`admin-service`](admin-service/) | 4001 | API do painel administrativo |

**Tecnologias:** Node.js, TypeScript, Fastify 5, Prisma, PostgreSQL 16 e Redis 7 no backend; Vite,
Tailwind, shadcn/Radix e TanStack Query nos frontends. Cada serviço tem o próprio banco.

## Como subir localmente

### Pré-requisitos

- Node.js 22.13 ou superior e npm
- [Podman](https://podman.io/) com `podman compose` funcionando
- Bash (no Windows, use o Git Bash)
- Opcional, para a IA: uma chave do Gemini ou o [LM Studio](https://lmstudio.ai/)

Rode todos os comandos abaixo no Bash, a partir da raiz do repositório.

### 1. Crie os arquivos `.env`

```bash
for s in auth billing core-finance ai notification admin; do
  cp -n "$s-service/.env.example" "$s-service/.env"
done

node scripts/generate-internal-keys.mjs                                    # chaves entre serviços
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # gera um segredo
```

Rode o último comando duas vezes, para ter dois segredos diferentes, e preencha:

| Variável | Onde | Valor |
|---|---|---|
| `JWT_SECRET` | auth, billing, core-finance, ai | O primeiro segredo, **igual** nos quatro |
| `ADMIN_JWT_SECRET` | admin | O segundo segredo |
| `INTERNAL_JWT_PRIVATE_KEY` | os seis | O valor de `<SERVICO>_INTERNAL_JWT_PRIVATE_KEY` daquele serviço |
| `INTERNAL_JWT_PUBLIC_KEYS` | todos, menos admin | O valor de mesmo nome, igual em todos |
| `SMTP_HOST` | notification | `financas-mailpit` |
| `GEMINI_API_KEY` | ai, core-finance | Sua chave. Sem ela, mantenha o valor de exemplo |
| `LMSTUDIO_BASE_URL` | ai | Comente a linha: o script descobre o endereço certo |

Nas chaves `INTERNAL_JWT_*`, use o nome **sem** o prefixo do serviço e coloque o JSON entre aspas
simples:

```env
INTERNAL_JWT_PRIVATE_KEY='{"crv":"Ed25519","d":"...","x":"...","kty":"OKP"}'
```

Sem uma chave válida do Gemini nem o LM Studio, o app funciona, mas os recursos de IA não respondem.

### 2. Suba o banco e aplique as migrations

Os containers não aplicam migrations sozinhos. Faça isto na primeira vez e sempre que surgir uma
migration nova:

```bash
podman compose -f docker/docker-compose.yml up -d

for s in auth billing core-finance ai notification admin; do
  (cd "$s-service" && npm ci && npx prisma migrate deploy) || break
done
```

Se a conexão com o banco falhar, espere alguns segundos e repita o segundo comando: na primeira
subida, o Postgres ainda está criando os bancos.

### 3. Suba a aplicação

```bash
./scripts/start-stack.sh --build
```

A primeira execução demora, porque constrói todas as imagens. Nas próximas, omita `--build` se o
código não mudou.

### 4. Crie os planos e o administrador

Só na primeira vez. Sem os planos, os limites e os recursos pagos não funcionam.

```bash
podman exec billing-service npm run seed
podman exec -e ADMIN_SEED_PASSWORD='<uma-senha-forte>' admin-service npm run seed
```

### 5. Acesse

| Endereço | O que é |
|---|---|
| <http://localhost:8080> | App do usuário. Crie sua conta pela própria tela |
| <http://localhost:8081> | Painel administrativo. Entre com `admin@finwise.local` e a senha do passo 4 |
| <http://localhost:8025> | Mailpit, onde chegam os e-mails enviados localmente |
| <http://localhost:9000/health> | Verificação do gateway da API |

Localmente os pagamentos ficam desligados, e a troca para um plano pago é imediata e sem cobrança.
O Open Finance também começa desligado; para ativá-lo, veja [`docs/open-finance.md`](docs/open-finance.md).

Para derrubar tudo, mantendo os dados:

```bash
./scripts/start-stack.sh --down
```

### Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Container reinicia com `Invalid environment variables` | Falta uma variável no `.env`. Veja `podman logs <serviço>` |
| `502` no gateway | O serviço está fora do ar ou rodando com `npm run dev`, que o gateway não alcança |
| Erro de tabela inexistente | Faltam as migrations do passo 2 |
| Mudança no `.env` sem efeito | Recrie o container: `./scripts/start-stack.sh --down` e suba de novo |
| E-mail não chega ao Mailpit | `SMTP_HOST` ainda está como `localhost` |

O guia completo, com Docker, LM Studio, acesso remoto e particularidades do Podman no Windows, está
em [`docs/stack-runtime.md`](docs/stack-runtime.md).

## Desenvolvimento

Para trabalhar em um frontend com recarga automática, deixe a stack no ar, pare o container dele e
rode o Vite na mesma porta:

```bash
podman stop finwise-hub
cd finwise-hub && { [ -f .env ] || cp .env.example .env; } && npm ci && npm run dev
```

Comandos úteis:

| Comando | Onde | O que faz |
|---|---|---|
| `npm test` | pasta do projeto | Testes unitários |
| `npm run typecheck` | pasta do serviço | Checagem de tipos |
| `node scripts/test-integration-all.mjs` | raiz | Testes de integração dos seis serviços |
| `npm test` | `e2e/` | Testes de ponta a ponta. Veja [`e2e/README.md`](e2e/README.md) |

## Documentação

- [`docs/stack-runtime.md`](docs/stack-runtime.md): execução local e diagnóstico
- [`docs/ci-cd.md`](docs/ci-cd.md): pipeline, deploy e rollback
- [`docs/open-finance.md`](docs/open-finance.md): integração com a Pluggy
- [`docs/ai-chat.md`](docs/ai-chat.md): chat com os dados
- [`AGENTS.md`](AGENTS.md): mapa detalhado do código e regras para agentes de IA
