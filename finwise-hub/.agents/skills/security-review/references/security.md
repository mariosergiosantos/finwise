# Segurança

## Tratamento de Tokens

- Tokens ficam no `localStorage` como `finwise-token` (access) e `finwise-refresh-token`.
- Ambos são limpos no logout ou falha de refresh; não deixe tokens órfãos no armazenamento.
- O access token tem TTL de 15 minutos; o backend rotaciona refresh tokens a cada uso.
- Não leia ou escreva tokens fora de `src/lib/api.ts` e `src/hooks/useAuth.tsx`.

## Segurança do Fluxo de Auth

- Falha em `POST /auth/refresh` deve disparar `window.dispatchEvent(new Event('auth:logout'))`, remover ambos os tokens e lançar exceção — nessa ordem.
- `ProtectedRoute` em `src/App.tsx` guarda todas as rotas não-auth; não o contorne.
- A fila de 401 concorrente em `api.ts` previne múltiplas chamadas de refresh simultâneas; preserve essa lógica.

## Segurança de Upload

- `api.upload()` usa `fetch` simples com `FormData`; não adicione `Content-Type` manualmente.
- Deixar o browser definir o boundary multipart é o comportamento correto.

## Ambiente e Secrets

- `VITE_API_URL` é configuração pública do frontend; seguro para expor.
- Nenhum outro secret pertence a variáveis de ambiente do frontend.
- Nunca commite valores reais de `.env`, tokens JWT ou chaves privadas.

## Fronteira de Autorização

- O frontend aplica apenas o gate de autenticação (o usuário está logado?).
- Toda autorização no nível de recurso (este usuário possui este recurso?) pertence à API do backend.
- Não adicione verificações de ownership no lado do cliente para recursos do backend.
