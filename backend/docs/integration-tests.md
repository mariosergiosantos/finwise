# Testes de Integracao com Podman

Esta suite valida o backend com Fastify, Prisma, Postgres, Redis e IA stubada. A meta inicial e manter uma cobertura de integracao perto de 40% sem alterar o threshold global de 90% usado pela suite completa.

No Windows com Podman, o caminho oficial deste repositorio e o script Bash com `podman run`. O harness tambem tem suporte a Testcontainers quando `INTEGRATION_EXTERNAL_SERVICES` nao estiver definido, mas o script oficial usa containers externos gerenciados pelo Podman porque o socket SSH/npipe do Podman pode travar com Testcontainers Node neste ambiente.

## Pre-requisitos

- Bash disponivel no terminal usado para executar os comandos.
- Podman instalado e com uma machine/conexao ativa.
- Node.js e dependencias instaladas com `npm install`.

Valide o ambiente:

```bash
podman --version
podman system connection list
```

O script nao depende de Docker Desktop nem de portas fixas. Ele publica portas dinamicas e passa as URLs para o Jest por variaveis de ambiente.

## Comandos

Executar a suite de integracao:

```bash
bash scripts/test-integration-podman.sh
```

Executar com cobertura:

```bash
bash scripts/test-integration-podman.sh --coverage
```

O script chama `npm run test:integration` usando `jest.integration.config.js`. Essa config remove o threshold global para permitir medir a cobertura propria da suite de integracao.

## Containers usados

A suite oficial sobe containers com `podman run` no script Bash:

- Postgres: `postgres:16-alpine`
- Redis: `redis:7-alpine`
- WireMock: `wiremock/wiremock:3.9.2`

O script injeta `DATABASE_URL`, `REDIS_URL`, `OLLAMA_HOST`, `AI_PROVIDERS=ollama` e `INTEGRATION_EXTERNAL_SERVICES=true`. O harness em `src/test/integration/helpers/containers.ts` usa essas URLs, roda `prisma migrate deploy`, configura o stub do WireMock e so entao importa `src/app.ts`.

Se alguem rodar `npm run test:integration` diretamente sem `INTEGRATION_EXTERNAL_SERVICES=true`, o harness tenta subir os mesmos servicos com Testcontainers. Esse caminho fica como compatibilidade para ambientes onde o runtime Docker-compatible funciona bem.

## IA com WireMock

Os testes nao chamam Gemini nem Ollama reais. Em integracao, `AI_PROVIDERS=ollama` forca o `AIAdapter` a usar apenas o provider Ollama. O `OLLAMA_HOST` aponta para WireMock, que responde `POST /api/generate` com JSON previsivel.

Esse desenho valida o fluxo real do `AIAdapter`, controller, service e persistencia de `AiInsight`, sem depender de rede externa ou custo de IA.

## Politica para novos testes

- Use o harness comum em `src/test/integration/helpers/containers.ts`.
- Nao mocke Prisma em testes de integracao reais.
- Nao chame provedores externos reais de IA.
- Prefira seeds minimos e dados isolados por usuario.
- Cubra ownership, validacao Zod, hooks JWT, migrations e comportamento de banco quando o fluxo depender deles.

## Troubleshooting

### Podman sem conexao ativa

Rode:

```bash
podman system connection list
```

Se a machine nao estiver ativa, inicie-a com o comando apropriado do seu ambiente Podman antes de rodar a suite.

### Testcontainers travando com Podman

Use o comando oficial `bash scripts/test-integration-podman.sh`. Ele evita o caminho Testcontainers e gerencia Postgres, Redis e WireMock diretamente com `podman run` e `trap` de cleanup.

### Falha em migrations Prisma

O harness roda:

```bash
npx prisma migrate deploy
```

Se falhar, cheque se o schema e as migrations estao consistentes. Este repositorio ja teve historico de drift de migrations, entao trate falhas de migration como problema real de integracao, nao como detalhe do teste.

### Containers presos apos interrupcao

Liste containers relacionados:

```bash
podman ps -a
```

Remova manualmente os containers de teste se uma execucao tiver sido interrompida antes do teardown:

```bash
podman rm -f <container-id>
```

### Bash indisponivel

Os comandos oficiais deste fluxo sao Bash. Se o terminal atual nao conseguir iniciar Bash, abra Git Bash, WSL ou outro shell Bash configurado e execute os mesmos comandos a partir da raiz do backend.
