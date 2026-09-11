---
name: security-review
description: Use ao revisar ou alterar fluxo de auth, tratamento de tokens, localStorage, uploads de arquivos ou qualquer código que toca credenciais.
---

# Revisão de Segurança

Use ao trabalhar em:

- `src/lib/api.ts` — injeção de token, fluxo de refresh, tratamento de 401.
- `src/hooks/useAuth.tsx` — contexto de auth, armazenamento de tokens, ciclo de vida da sessão.
- `src/hooks/useInvoiceUpload.ts` — tratamento de upload de arquivos.
- Qualquer código que toca `localStorage` ou variáveis de ambiente `VITE_*`.

## Regras Chave

- Lógica de token deve ficar apenas em `api.ts` e `useAuth.tsx`.
- Falha no refresh deve disparar `auth:logout`, limpar ambas as chaves do localStorage e lançar exceção.
- Handlers de upload não devem definir `Content-Type` para multipart; o browser gerencia o boundary.
- O frontend não deve implementar lógica de autorização; delegue às respostas da API do backend.
- Variáveis `VITE_*` são seguras para exposição pública; nunca coloque secrets de API ou credenciais nelas.
- Nunca commite valores de `.env`, tokens ou credenciais.

## Referências

Carregue apenas o que a tarefa precisa:

- Fronteiras de segurança, tratamento de tokens, regras de upload: `references/security.md`
