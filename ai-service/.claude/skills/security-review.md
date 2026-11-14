---
name: security-review
description: Use ao alterar autenticacao, service tokens, rate limits, logs ou variaveis de ambiente neste microservico.
---

# Revisao de Seguranca

Revise autenticacao entre servicos, escopo de endpoints, logs e controles de custo.

## Workflow

1. Identifique endpoints publicos (usuario JWT) e internos (service token).
2. Verifique hooks de auth corretos em cada rota.
3. Valide todos os inputs com Zod.
4. Verifique variaveis de ambiente criticas.
5. Verifique logs: nenhum prompt de IA bruto ou token pode aparecer.
6. Verifique rate limits em endpoints de custo elevado.
7. Adicione testes para service token incorreto e inputs invalidos.

## Regras Locais

- Endpoints internos: apenas `verifyServiceToken`; nunca aceitem JWT de usuario.
- Endpoints publicos: JWT de usuario quando expostos para clientes externos.
- Logs: nunca incluir prompts brutos de IA, respostas completas de IA ou o JWT interno.
- Variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, GEMINI_API_KEY.
- Variaveis opcionais: LMSTUDIO_BASE_URL, LMSTUDIO_MODEL, AI_PROVIDERS.
- Erros ao cliente: mensagens concisos; detalhes tecnicos apenas em logs fora de producao.
