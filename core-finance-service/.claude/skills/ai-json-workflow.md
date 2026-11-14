---
name: ai-json-workflow
description: Use ao trabalhar com prompts de IA, chamadas ao AIAdapter, parsing de JSON de modelos, categorizacao automatica ou geracao de insights neste microservico.
---

# Workflow de IA e JSON

Prompts e JSON de IA devem ser robustos, validados e sem dados sensiveis.

## Workflow

1. Identifique o fluxo de IA: categorizacao, insight ou parsing de fatura.
2. Verifique feature gate antes de chamar IA.
3. Use `aiAdapter.generate(prompt, { format: 'json' })` para respostas JSON.
4. Defina schema Zod para o JSON esperado.
5. Parse o resultado com `safeParse`; trate erros de parsing graciosamente.
6. Nao inclua dados sensiveis nos prompts.
7. Use cache (`TransactionCache`, `CompanyIntelligence`) para evitar chamadas repetidas.
8. Adicione testes mockando `aiAdapter.generate` com respostas validas e invalidas.

## Regras Locais

- Nunca chame `gemini.ts` ou `lmstudio.ts` diretamente dos modulos.
- JSON de IA e nao confiavel; sempre valide.
- Cache de categorizacao deve ser checado antes de chamar IA.
- Prompts nao devem conter senhas, tokens ou dados pessoais completos.
- Fallback Gemini -> LM Studio e gerenciado pelo `aiAdapter`; nao implemente manualmente.
- Em caso de falha total de IA: retorne erro claro ao usuario, nao salve dados parciais.
