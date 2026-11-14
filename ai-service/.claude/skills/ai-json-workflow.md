---
name: ai-json-workflow
description: Use ao trabalhar com prompts de IA, chamadas ao AIAdapter, parsing de JSON de modelos, categorizacao automatica ou geracao de insights neste microservico.
---

# Workflow de IA e JSON

Prompts e JSON de IA devem ser robustos, validados e sem dados sensiveis.

## Workflow

1. Identifique o fluxo de IA: categorizacao, insight financeiro ou financial-insight.
2. Verifique cache em camadas antes de chamar IA (`TransactionCache`, `CompanyIntelligence`).
3. Use `aiAdapter.generate(prompt, { format: 'json' })` para respostas JSON.
4. Defina schema Zod para o JSON esperado.
5. Parse o resultado com `safeParse`; trate erros de parsing graciosamente.
6. Nao inclua dados sensiveis nos prompts.
7. Persista o resultado no cache e nas tabelas de insight.
8. Adicione testes mockando `aiAdapter.generate` com respostas validas e invalidas.

## Regras Locais

- Nunca chame `gemini.ts`, `lmstudio.ts`, `openrouter.ts` ou `anthropic.ts` diretamente dos modulos ou workers.
- JSON de IA e nao confiavel; sempre valide.
- Cache deve ser checado antes de chamar IA para evitar chamadas desnecessarias.
- Prompts nao devem conter senhas, tokens ou dados pessoais completos.
- Fallback entre provedores (ordem em `AI_PROVIDERS`, modelo em `*_MODEL`) e gerenciado pelo `aiAdapter`; nao implemente manualmente.
- Em workers: em caso de falha total de IA, nao fazer XACK; permitir retry.
