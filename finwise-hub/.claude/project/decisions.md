# Decisões

Decisões arquiteturais não-óbvias. Não duplica o que é claro a partir do `package.json` ou do código-fonte.

## Armazenamento de tokens no localStorage (substituída)

> **Substituída.** O refresh token migrou para cookie HttpOnly e o access token passou a ficar só em
> memória (`src/lib/api.ts`). O texto abaixo fica como registro histórico; ver também "Indício de
> sessão no localStorage".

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

## Sistema visual "neutro com um acento" (portal, admin e landing)

Os três frontends compartilham os mesmos tokens (`src/index.css`; o do admin é espelho do portal).
Decisões que não são óbvias ao ler o código:

- **Cor só quando significa algo.** O único acento é `primary` (verde-petróleo). `positive` / `negative` /
  `warning` indicam dinheiro entrando, saindo e alerta, nunca decoração. `accent` é o cinza de hover do
  shadcn. O admin não tem cor própria: distingue-se pelo selo "Admin" na sidebar.
- **Hierarquia pelo tamanho.** Cada tela tem no máximo um `Stat size="hero"`, seguido de `StatRow`. Cards de
  resumo repetidos foram abolidos.
- **Estado só aparece quando foge do esperado.** Ativo, no limite, em andamento e confirmada ficam sem selo.
- **Gráficos:** paleta categórica de 8 cores em ORDEM FIXA (`--chart-1..8`, `src/lib/chart-theme.ts`),
  validada para daltonismo e contraste nos dois temas. Categorias nominais usam uma cor só. O tom de
  acento (teal escuro) não passa como cor de série; por isso a série 1 é um teal mais claro. Se mudar uma
  cor, valide de novo a paleta inteira.
- **Exceção no admin: `--environment` (índigo).** Não é acento: marca o ambiente administrativo (faixa fixa
  no topo e selo "Admin") para ninguém agir no painel achando que está no portal. Só existe no admin.
- **Composições (rosca) sempre com rótulo visível** (`BreakdownDonut`): nome, valor e % ao lado. Duas cores da
  paleta clara ficam abaixo de 3:1 sobre branco, então a cor nunca pode ser o único jeito de ler a fatia. Mais de
  8 fatias viram "Outros" (`foldBreakdown`), nunca cores repetidas.
- **Patrimônio líquido usa o saldo das contas** (`/accounts/summary`), nunca o resultado do mês. Sem conta
  cadastrada, o painel oferece o cadastro em vez de estimar um saldo.
- **Fonte Geist auto-hospedada** (`@fontsource-variable/geist`): sem Google Fonts, o que também mantém a CSP
  de fontes em `'self'`.
- **Marca:** "FinWise" em todas as telas (antes o portal dizia "FinIntelligence"). O e-mail do DPO e os campos
  pendentes de revisão jurídica nas páginas legais não foram alterados.
- **Marca: monograma "fw" em traço único** (opção C do estudo de logos, 2026-11-13). O traço do "f" vira o "w",
  que termina em alta como a linha de um gráfico; Geist semibold para o nome. O desenho vive em
  `src/components/brand/Logo.tsx` (espelhado em `admin-hub/src/components/brand/Logo.tsx`; mantenha os dois
  iguais), em `public/favicon.svg` dos dois hubs (portal verde-petróleo, admin índigo de ambiente) e nos PNGs
  de `finwise-hub/public/` (`icon-192`, `icon-512`, `apple-touch-icon`, `favicon.ico`, `og-image`), gerados a
  partir do mesmo traço. Traço 6 em `LogoMark` (5,5 na arte de apresentação) para aguentar 16 a 24 px. Alternativas
  descartadas: A (F em barras, a marca provisória anterior), B (barras 50-30-20, lembra o ícone de alinhar
  texto) e D (recibo, perde o F em 16 px). Pendente: busca de anterioridade no INPI antes de divulgar.
- **Afirmações de confiança só com lastro.** A seção "Segurança e privacidade" da landing e o FAQ só dizem o que o
  sistema faz e a Política de Privacidade declara (HTTPS, hash de senha, consentimento revogável no Open Finance,
  exportação/exclusão, não venda de dados). Antes, o FAQ prometia criptografia "em repouso" e "nunca compartilhar com
  terceiros", o que a Política não sustenta. Nova afirmação aqui exige lastro no código ou na Política.
- **Movimento.** Transições curtas (barras de progresso em 300ms) e nenhuma animação de entrada. `prefers-reduced-motion`
  é respeitado globalmente em `index.css` e na rolagem da landing (`scrollToSection`).
- **Reforço positivo agregado.** Selos por orçamento ficam neutros dentro do limite; quando nenhum passa de 80%
  (mesmo arredondamento da tela, `src/lib/budget-status.ts`), o painel e Orçamentos dizem "Todos os orçamentos dentro
  do limite".
- **E-mails seguem o mesmo sistema visual** (`notification-service/src/templates/layout.ts`): fundo neutro, cartão
  branco com borda fina, um destaque grande (como o `Stat hero`) e um único botão no acento. As cores são hex
  derivadas dos tokens do portal (`templates/email/tokens.ts`); se a marca mudar, atualize os dois. Template nunca monta
  HTML com dado do usuário: usa `paragraph()` / `note()` / `highlight`, que escapam por padrão. Datas e valores passam
  por `templates/email/format.ts` (fuso de Brasília, BRL com milhar): os produtores mandam ISO cru.
- **Logo "fw" nos e-mails vai embutido (anexo inline `cid:`)**, não por URL: `templates/email/logo-asset.ts` guarda o PNG
  (144px, renderizado do `finwise-hub/public/favicon.svg`) e o provider só o anexa quando o HTML o referencia. Aparece sem
  hospedagem nem `APP_PUBLIC_URL`, e sem pixel externo. Se a marca mudar, regenere o PNG. O nome "FinWise" fica em texto
  ao lado, para quem bloqueia imagens.
- **Links nos e-mails dependem de `APP_PUBLIC_URL`** (opcional). Sem ela, o e-mail traz a instrução em texto (`fallback`),
  como antes. URL externa (recibo) só entra se for `https`.
- **SMS sai sem acentos e sem espaço não separável** (`lib/sms-text.ts`): um caractere fora do GSM-7 faz o SMS inteiro
  ir em UCS-2 (70 caracteres por segmento). O `Intl` coloca espaço não separável em "R$ 1.500,00"; sem tratar, o SMS
  encarecia mesmo sem acento. WhatsApp e e-mail mantêm o texto original.

## Páginas públicas pré-renderizadas, montadas sem hidratação

As páginas públicas (landing, funcionalidades, legais) são renderizadas no build
(`src/prerender/entry.tsx` + `scripts/prerender.mjs`) e servidas como HTML pronto, para
buscadores e redes sociais lerem o conteúdo sem executar JavaScript. No navegador o React monta
com `createRoot` e substitui o snapshot, em vez de `hydrateRoot`.

Trade-off: hidratação evitaria recriar o DOM, mas exigiria que o primeiro render do cliente fosse
idêntico ao do servidor. O `next-themes` injeta um `<script>` inline (bloqueado pela CSP
`script-src 'self'`), e `CookieBanner`/sessão dependem do navegador, o que geraria divergências.
Para não piscar, `src/main.tsx` pré-carrega o chunk da rota (`lazyWithPreload`) antes de montar,
`public/boot.js` aplica o tema antes da primeira pintura e o `HomeRoute` mantém a landing
enquanto a sessão é verificada. Migrar para SSR/hidratação completa (ex.: framework mode do React
Router) é o caminho se o conteúdo público crescer muito.

## URL pública e indexação decididas em runtime, não no build

A imagem do `finwise-hub` é a mesma em staging e produção, então o HTML gerado leva o marcador
`__SITE_URL__`, trocado pelo nginx (`sub_filter`) pelo `SITE_URL` do ambiente. A indexação falha
fechada: só `SEO_INDEXABLE=true` (definido apenas no `.env` de produção) remove o
`X-Robots-Tag: noindex`.

## Indício de sessão no localStorage

`finwise-session-hint` é um booleano gravado por `useAuth` ao entrar e apagado ao sair. Não é
credencial (a sessão continua no cookie httpOnly) e serve só para a home pré-renderizada não
mostrar a landing a quem será levado ao dashboard. Está declarado na Política de Cookies.
