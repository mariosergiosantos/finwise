# Design: Migração de tokens para cookie HttpOnly

**Data:** 2026-06-01  
**Serviços afetados:** finwise-hub, admin-hub, auth-service, admin-service  
**Motivação:** Tokens de acesso e refresh armazenados em `localStorage` são extraídos por qualquer XSS. O refresh token tem impacto crítico pois renova sessões indefinidamente.

---

## 1. Arquitetura geral

Cada par frontend/backend adota a mesma estratégia:

| Token | Onde fica | Acessível por JS? | Persiste no reload? |
|---|---|---|---|
| Access token | Variável de módulo em `api.ts` | Não | Não (recuperado via refresh na montagem) |
| Refresh token | Cookie `HttpOnly; Secure; SameSite=Lax` | Não | Sim (até expirar ou logout) |

### Fluxo de login
```
POST /auth/login  →  body: { token }
                  →  Set-Cookie: refresh_token=<val>; HttpOnly; Secure; SameSite=Lax; Path=/auth
```

### Fluxo de refresh (automático, sem interação do usuário)
```
POST /auth/refresh  (sem body, credentials:'include')
                  →  lê cookie refresh_token
                  →  body: { token }
                  →  Set-Cookie: refresh_token=<novo>; ...  (rotação)
```

### Fluxo de logout
```
POST /auth/logout  (sem body, credentials:'include')
                  →  revoga refresh token no banco/Redis
                  →  Set-Cookie: refresh_token=; Max-Age=0  (apaga o cookie)
```

### Inicialização do SPA (substituição da leitura de localStorage)
```
página carrega → tryRefresh() → cookie enviado automaticamente
  → sucesso: setAccessToken(token) → GET /auth/me → usuário setado
  → falha:   setLoading(false) → tela de login
```

---

## 2. Mudanças nos backends

### Dependência nova (ambos)
- `@fastify/cookie`

### auth-service

**`src/app.ts`**
- Registrar `@fastify/cookie`
- Adicionar `credentials: true` ao CORS

**`src/modules/auth/auth.controller.ts`**
- `login` e `register`: remover `refreshToken` do body → `reply.setCookie('refresh_token', value, cookieOptions)`
- `refresh`: ler `request.cookies.refresh_token` → setar novo cookie na resposta
- `logout`: ler `request.cookies.refresh_token` → revogar → `reply.clearCookie('refresh_token', { path: '/auth' })`

**`src/modules/auth/auth.schema.ts`**
- Remover campo `refreshToken` dos schemas de `refresh` e `logout`

**Cookie options (auth-service):**
```ts
{
  httpOnly: true,
  secure: NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/auth',
  maxAge: 7 * 24 * 60 * 60, // 7 dias — alinhado ao TTL definido em auth.service.ts:28
}
```

### admin-service

Mesma estrutura. Diferenças:
- Nome do cookie: `admin_refresh_token`
- `Path: '/admin/auth'`
- `maxAge`: alinhar ao TTL do refresh token de admin
- CORS já tem `credentials: true` — confirmar que cobre as rotas de auth

---

## 3. Mudanças nos frontends

### `src/lib/api.ts` (finwise-hub e admin-hub)

**Access token em memória:**
```ts
let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => { accessToken = t; };
```

**`tryRefresh()` — passa a ser exportada:**
- Remove leitura de `localStorage`
- `fetch('/auth/refresh', { method: 'POST', credentials: 'include' })` — sem body
- Sucesso: `setAccessToken(data.token)` → retorna token
- Falha: `setAccessToken(null)` → retorna `null`

**`request()`:**
- Lê `accessToken` da variável de módulo
- Adiciona `credentials: 'include'` a todos os `fetch`
- Remove todas as referências a `localStorage`

**`upload()`** (finwise-hub apenas):
- Lê `accessToken` da variável de módulo em vez de `localStorage`

### `src/hooks/useAuth.tsx` (finwise-hub)

- **Montagem:** remove `localStorage.getItem('finwise-token')` → chama `tryRefresh()` diretamente
- **`signIn`:** remove `localStorage.setItem` → chama `setAccessToken(token)`
- **`signUp`:** idem
- **`signOut`:** remove `localStorage.removeItem` e remoção do body `{ refreshToken }` → `setAccessToken(null)` + POST `/auth/logout` com `credentials: 'include'` e sem body (backend lê o cookie)
- **`auth:logout` event:** `setAccessToken(null)` (sem localStorage a limpar)

### `src/hooks/useAdminAuth.tsx` (admin-hub)

Mesma lógica. Diferenças:
- `setAccessToken` do módulo `admin-hub/src/lib/api.ts`
- Evento `admin-auth:logout`

### Remoção completa das chaves de localStorage
As chaves abaixo desaparecem do código:
- `finwise-token`
- `finwise-refresh-token`
- `admin-token`
- `admin-refresh-token`

---

## 4. Testes

### backends (Jest + `app.inject()`)

- `POST /auth/login`: resposta contém `Set-Cookie` com `refresh_token` HttpOnly; body **não** contém `refreshToken`
- `POST /auth/refresh`: sem body, com cookie simulado → retorna novo access token e novo cookie
- `POST /auth/logout`: cookie apagado (`Max-Age=0`) e token revogado no banco/Redis
- Erro — refresh sem cookie: 401
- Erro — refresh com token revogado: 401

### frontends (Vitest)

- `useAuth`/`useAdminAuth` montagem: mock de `tryRefresh` retornando token → usuário carregado sem tocar `localStorage`
- `signIn`: `setAccessToken` chamado; `localStorage` não tocado
- `signOut`: `setAccessToken(null)` chamado; POST logout com `credentials: 'include'`
- `api.ts tryRefresh`: fetch chamado com `credentials: 'include'` e sem body

---

## 5. Migração em produção

Usuários com sessão ativa no `localStorage` serão deslogados no próximo deploy — o novo código ignora o `localStorage` e não encontra cookie (ainda não existe). Eles verão a tela de login e farão login novamente, recebendo o cookie HttpOnly.

**Não há rollback silencioso necessário.** A tela de login é o comportamento correto para sessão inválida. Recomendar deploy fora do horário de pico ou comunicar usuários com antecedência.

---

## 6. Fora de escopo

- CSP (Content Security Policy) — mitigação complementar, tratada separadamente
- BFF (Backend for Frontend) — arquitetura mais complexa, não necessária aqui
- Rotação de refresh token já existe no backend atual — mantida sem alteração
