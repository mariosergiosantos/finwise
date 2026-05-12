# Decisões

Decisões arquiteturais não-óbvias. Não duplica o que é claro a partir do `package.json` ou do código-fonte.

## Armazenamento de tokens no localStorage

Tokens JWT são armazenados no `localStorage` em vez de cookies `httpOnly`.

Trade-off: risco de XSS vs. simplicidade operacional. Cookies `httpOnly` exigiriam credenciais CORS com cookies, configuração SameSite e tratamento de cookies no backend. Aceito porque:
- O backend rotaciona refresh tokens a cada uso.
- Access tokens de vida curta (15 min) limitam a janela de exposição.
- O app é um SPA de origem única sem risco de execução de scripts de terceiros além de dependências de CDN.

Se exposição a XSS se tornar uma preocupação real, migre para cookies `httpOnly` coordenados com a configuração CORS do backend.

## Sem Redux ou Zustand

TanStack Query trata 95%+ do estado (estado de servidor). O único estado apenas do cliente é a sessão de auth, tratada por um React context. Adicionar uma biblioteca de estado do cliente seria prematuro e introduziria um modelo mental extra sem benefício atual.

## Fila de retry de 401 concorrente em api.ts

`api.ts` serializa respostas 401 concorrentes através de uma fila em vez de disparar múltiplas chamadas de refresh. Isso previne condições de corrida quando múltiplos hooks disparam simultaneamente no carregamento da página. A fila é em memória e reinicia no recarregamento da página.

## Escopo de query keys com user.id

Todas as query keys autenticadas incluem `user?.id` como segundo segmento. Isso previne que dados cacheados desatualizados vazem entre sessões de usuário no mesmo browser (ex.: após logout + re-login com uma conta diferente na mesma aba).

## shadcn/Radix em vez de biblioteca de componentes de terceiros

Primitivos Radix headless com estilização Tailwind CSS evita lock-in em um design system opinativo. O modelo copy-owned do shadcn significa que os primitivos ficam no código-fonte e podem ser customizados sem fazer fork de uma dependência.

## Vitest em vez de Jest

Suporte nativo a ESM, integração com plugin Vite e feedback de testes mais rápido em desenvolvimento. Sem camada de tradução de configuração entre transformações do Vite e do Jest.
