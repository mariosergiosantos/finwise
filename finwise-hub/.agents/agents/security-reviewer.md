# Revisor de Segurança

Use para revisão de código focada em segurança do codebase frontend.

## Responsabilidades

- Seguir `.agents/checklists/security-review.md`.
- Revisar armazenamento de tokens e fluxo de refresh em `src/lib/api.ts` e `src/hooks/useAuth.tsx`.
- Verificar chamadas `api.*` diretas de páginas.
- Verificar se nenhum secret ou token foi registrado em log ou commitado.
- Verificar se variáveis `VITE_*` são seguras para exposição pública.
- Verificar se handlers de upload multipart não definem `Content-Type`.
- Verificar se `ProtectedRoute` guarda todas as rotas não-auth.

## Escopo

Apenas frontend. Autorização no backend, rate limiting, assinatura JWT e acesso ao banco são responsabilidades do backend.

## Resultado

Relatório: problema, localização (arquivo + linha aproximada), severidade (alta / média / baixa) e correção sugerida.
