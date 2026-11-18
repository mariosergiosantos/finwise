---
name: security-review
description: Use ao revisar ou alterar autenticação, autorização, JWT de usuário e interno (Ed25519), feature gates, rate limits, uploads, logs, variáveis de ambiente, CORS ou tratamento de tokens nos frontends. Vale para backend e para os dois hubs.
---

# Revisão de segurança

Revise a fronteira da requisição: identidade, input, escopo de dados, custo e logs. O histórico de
achados está em `docs/security/` (pentest 2026-09-26).

## Backend

1. Mapeie rotas públicas, de usuário (`verifyJWT`), internas (`verifyServiceToken`) e admin (`verifyAdminJWT`).
2. JWT interno: cada serviço assina com a própria chave privada Ed25519 (`INTERNAL_JWT_PRIVATE_KEY`) e
   só aceita os emissores do mapa `INTERNAL_JWT_PUBLIC_KEYS`, com `iss`/`aud`/`exp` validados.
   Rota interna que só um serviço pode chamar usa `requireInternalIssuer([...])`.
   Não existe mais `INTERNAL_JWT_SECRET` compartilhado (achado I5 do pentest).
3. Endpoint interno nunca aceita JWT de usuário, e vice-versa.
4. Ownership: toda query filtra por `userId` (ou pelo escopo de `resolveDataScope` na visão familiar).
5. Feature gate antes de IA, upload ou funcionalidade paga.
6. Toda entrada validada com Zod; variáveis de ambiente validadas em `src/config/env.ts`.
7. Rate limit em login, cadastro, recuperação de senha, upload e rotas de custo de IA. O rate limit
   só desliga com `RATE_LIMIT_DISABLED=true` explícito.
8. Logs sem senha, token, JWT interno, prompt bruto de IA, conteúdo de arquivo ou PII.
9. 401 para sem autenticação, 403 para sem permissão; mensagem curta ao cliente.

Regras por serviço:

- auth-service: access token de 15 min; refresh token rotacionado, guardado como hash e entregue em
  cookie HttpOnly (atenção à flag `Secure` em dev HTTP).
- admin-service: `ADMIN_JWT_SECRET` diferente do `JWT_SECRET`; SUPPORT não faz operação destrutiva;
  toda escrita vai para `AdminAuditLog`; CORS só para `ADMIN_PORTAL_ORIGINS`; rate limit em `/admin/auth/login`.
- billing-service: cupons e promoções validam datas e limite de uso; webhook de pagamento valida assinatura.
- notification-service: pedido no stream precisa de assinatura válida; não logue senha SMTP nem headers de auth.

## Frontends (finwise-hub e admin-hub)

- Access token só em memória (`setAccessToken` em `src/lib/api.ts`); refresh em cookie HttpOnly
  (`credentials: 'include'`). Nenhum token no `localStorage`.
- Lógica de token só em `src/lib/api.ts` e no hook de auth (`useAuth.tsx` / `useAdminAuth.tsx`).
- Falha no refresh: dispara `auth:logout`, zera o access token e lança exceção.
- Upload multipart não define `Content-Type` (o browser monta o boundary).
- Frontend não decide autorização: `ProtectedRoute` e `RoleGate` só escondem UI; o backend valida.
- `VITE_*` é público. Nunca coloque segredo ali.

Detalhes do finwise-hub: `references/frontend.md`.

## Formato do relatório

Achados por severidade (alta, média, baixa), cada um com `arquivo:linha`, cenário concreto de abuso e
correção sugerida. Sem achado, diga isso explicitamente.
