---
name: ai-json-workflow
description: Use ao mexer em prompts, chamadas ao aiAdapter, parsing de JSON de modelo, categorização, insights ou no chat com os dados (tool calling) no core-finance-service ou no ai-service.
---

# IA e JSON de modelo

Resposta de modelo é entrada não confiável. Sempre valide antes de usar.

## Workflow

1. Identifique o fluxo: categorização, insight, parsing de fatura ou chat com os dados.
2. Cheque o feature gate antes de chamar IA (core-finance: `check-feature.ts`; chat: feature `ai_chat`).
3. Cheque o cache antes de chamar IA (`TransactionCache`, `CompanyIntelligence`, regras aprendidas em
   `core-finance-service/src/modules/categorization/`).
4. Chame `aiAdapter.generate(prompt, { format: 'json' })`.
5. Valide com um schema Zod e `safeParse`; trate a falha de parsing sem derrubar o fluxo.
6. Teste com `aiAdapter.generate` mockado devolvendo JSON válido, inválido e erro.

## Regras

- Nunca chame `gemini.ts`, `lmstudio.ts` ou outro provider direto de módulo ou worker. O fallback
  entre providers (ordem em `AI_PROVIDERS`) é do `aiAdapter`; não reimplemente.
- Prompt não leva senha, token nem dado pessoal completo.
- Falha total de IA: erro claro ao usuário, sem salvar dado parcial (worker: sem XACK).
- `merchantKey` existe espelhado em `ai-service/src/lib/merchant-key.ts` e
  `core-finance-service/src/lib/merchant-key.ts`. Mudou um, mude o outro igual.

## Chat com os dados (ai-service)

- Orquestrador em `ai-service/src/modules/chat/`, catálogo em
  `ai-service/src/modules/chat/tools/tool-catalog.ts`, limites em `chat-limits.ts`.
- Ferramenta nova = entrada no catálogo + endpoint somente leitura em `core-finance-service` ou
  `wealth-service` (`src/modules/ai-tools/`, só emissor `ai-service`), com escopo validado por
  `resolveDataScope` e **teste de escopo familiar**.
- Todo número é calculado no serviço de dados, em centavos; o modelo só redige. Ver `docs/ai-chat.md`.

## Testes locais com LM Studio

Um modelo por vez (memória da máquina). Antes de testar, rode `lms ps` e use só o modelo carregado.
