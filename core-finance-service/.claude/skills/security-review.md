---
name: security-review
description: Use ao alterar autenticacao, autorizacao, feature gates, uploads, rate limits, logs ou variaveis de ambiente neste microservico.
---

# Revisao de Seguranca

Revise identidade, input, escopo de dados, logs e controles de custo.

## Workflow

1. Identifique rotas publicas vs. protegidas.
2. Verifique hooks de auth (`verifyJWT`, `verifyServiceToken`).
3. Verifique feature gates em rotas premium.
4. Valide todos os inputs com Zod.
5. Verifique variaveis de ambiente criticas.
6. Verifique logs: nenhum prompt de IA bruto ou conteudo de arquivo.
7. Verifique rate limits em rotas de upload e custo de IA.
8. Adicione testes para feature gate negado e ownership violado.

## Regras Locais

- Feature gates verificados antes de qualquer chamada de IA.
- Uploads: limite de tamanho, tipo aceito, feature gate.
- Logs: nunca incluir prompts brutos de IA, conteudo de arquivos ou tokens.
- Variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, GEMINI_API_KEY.
- Variaveis opcionais: LMSTUDIO_BASE_URL, LMSTUDIO_MODEL, AI_PROVIDERS.
- Ownership: toda query de leitura/escrita/exclusao deve filtrar por `userId`.
- Erros ao cliente: mensagens concisos; detalhes tecnicos apenas em logs fora de producao.
