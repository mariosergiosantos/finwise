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

## Coverage mínima de feature em statements e lines

Neste frontend, a regra operacional para novas funcionalidades é preservar cobertura global mínima de `90%` em `statements` e `lines` no report do Vitest.

Trade-off: hoje o repositório ainda não sustenta `90%` em `branches` e `functions`, então usar esse threshold global agora quebraria a base atual sem refletir a meta real que o time já consegue validar continuamente. A escolha foi endurecer a guarda técnica onde o projeto já está estável (`statements` e `lines`) e exigir que toda feature nova venha acompanhada de testes no mesmo fluxo de implementação.

## Estado do onboarding guiado no `Profile` do auth-service

O checklist "Primeiros passos" precisa lembrar o que o usuário já fez. O estado ficou em três colunas
do model `Profile` (`onboardingSteps`, `onboardingCompletedAt`, `onboardingDismissedAt`), exposto no
`GET /auth/me` como um bloco `onboarding` próprio — não como campos crus dentro de `profile`.

Por que ali: `Profile` já é 1:1 com `User`, já é carregado no bootstrap da sessão e já tem um upsert
pronto. Guardar no `localStorage` faria o onboarding reaparecer em outro navegador e impediria medir
ativação; criar um serviço ou tabela só para isso seria desproporcional.

As escritas têm endpoints próprios (`POST /auth/onboarding/steps/:step` e `/dismiss`) em vez de
reusar `PUT /auth/me`, que tem rate limit de 10 requisições por hora — baixo demais para um checklist
que o usuário percorre numa sentada.

## Passo concluído = flag do servidor OU dado que já existe

Um passo do checklist conta como concluído tanto pela flag no servidor quanto pela presença do dado
real (conta, transação ou orçamento). Sem isso, quem já usava o produto veria o checklist pedindo
coisas que já fez. As queries de contas e orçamentos já são carregadas pelo Dashboard e o React Query
as deduplica; só a contagem de transações é uma consulta extra, e apenas enquanto o card está visível.

`dismissedAt` tem precedência absoluta e nunca é revertido: uma vez dispensado, o checklist não volta.
