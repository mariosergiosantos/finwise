---
name: ai-json-workflow
description: Use ao implementar ou revisar features de IA, prompts, chamadas ao AIAdapter, parsing de JSON da saída do modelo, categorização, parsing de notas fiscais, insights de analytics ou tratamento de PII em fluxos de IA.
---

# Workflow de IA com JSON

Todas as chamadas de IA passam por `aiAdapter.generate`. Trate a saída do modelo como input não confiável.

## Workflow

1. Sanitize dados sensíveis do usuário antes de adicioná-los a um prompt.
2. Solicite exatamente um formato JSON.
3. Chame `aiAdapter.generate(prompt, { format: 'json' })` quando esperar JSON.
4. Extraia o objeto ou array JSON defensivamente.
5. Valide dados parseados com Zod antes de usar ou persistir.
6. Forneça comportamento de fallback determinístico para falha do provedor, JSON inválido e baixa confiança.
7. Teste sucesso, falha do provedor, JSON inválido e confiança na fronteira.

## Referências Obrigatórias

- Leia `.claude/skills/ai-json-workflow/prompt-contracts.md` ao alterar prompts.
- Leia `.claude/skills/ai-json-workflow/zod-validation.md` ao fazer parsing da saída do modelo.
- Leia `.claude/skills/ai-json-workflow/pii-sanitization.md` quando prompts incluem dados de usuário, transação, arquivo ou conta.
