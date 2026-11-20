# Relatório de negócio, produto e histórico de features

Criado em: 2026-09-10
Última revisão: **2026-11-17** (visão atual do produto após as ondas 1 a 7 de 2026-11-14/15, Open
Finance, chat com os dados e conciliação de fatura)

Escopo analisado: `auth-service`, `billing-service`, `core-finance-service`,
`admin-service`, `ai-service`, `notification-service`, `finwise-hub`, `admin-hub`.

Este relatório complementa `RELATORIO_ARQUITETURA_SISTEMA.md` (arquitetura/segurança/confiabilidade)
com a visão de **negócio e produto**: o que existe, o que falta para lançar para outras pessoas além
do dono, e o histórico de features. O detalhe das ondas de novembro está em
`docs/analise-design-produto.md`.

## Sumário executivo

O FinWise deixou de ser "controle de gastos com IA" e virou um app de finanças pessoais completo
para o padrão brasileiro: contas por instituição, cartão com fatura, transferência, fixos e
parcelados, metas que movem dinheiro, Open Finance via Pluggy, conciliação da fatura com o arquivo
do banco e um chat que responde perguntas sobre os próprios dados.

Dos bloqueadores de lançamento público de setembro, **LGPD foi resolvido** (exportação completa e
apagamento definitivo em 30 dias, 2026-11-14). Seguem bloqueando:

1. **Textos jurídicos** (`[REVISAR COM JURÍDICO]` em 14 pontos do `finwise-hub`: razão social, CNPJ,
   foro, e-mail de suporte, prazo de retenção fiscal).
2. **Cobrança real nunca provada**: `PAYMENTS_ENABLED` desligado e dois defeitos confirmados no código
   (I4: pagamento com falha de processamento não é reprocessado; I5: trocar de um plano pago para
   outro deixa a assinatura antiga cobrando).
3. **Open Finance em produção** depende de contrato e credenciais da Pluggy, embora os textos públicos
   já o apresentem como disponível (decisão da onda 7).

Muita coisa nova ainda **não está na `main`**: chat com os dados, instituições gerenciáveis, visão por
fatura e conciliação vivem em branches empilhadas (ver arquitetura, seção 5).

## Diagnóstico por serviço/área

### core-finance-service (dia a dia)

- **Transações**: CRUD, lote, filtros, resumo, upload de extrato/fatura com IA, exportação CSV em
  todos os planos (até 50.000 linhas, aviso quando corta), lista em cartões no celular.
- **Modelo financeiro** (novo em novembro): transferência entre contas próprias, lançamentos fixos e
  parcelados ("10x") com job que lança sozinho, orçamento que vale até mudar (versões por mês), painel
  com escolha de mês e comparação com o anterior.
- **Instituições e contas**: instituição (banco, corretora) é a fonte única; conta nasce ligada a ela e
  zerada, o saldo vem das transações. Na branch do chat as instituições ficam gerenciáveis pelo usuário
  e o investimento manual é atrelado a uma conta de investimento.
- **Cartão de crédito**: detalhes do cartão, estatísticas no painel, pagamento de fatura fora do saldo
  da conta. Em branch: mês pela data da compra, visão "por fatura" e **conciliação** com o xlsx/csv do
  banco (comparar, aplicar correções, adoção no sync). Limite conhecido: faturas antigas do Itaú não
  fecham pela Pluggy.
- **Categorização que aprende**: regra do usuário primeiro, IA depois; fila "A revisar" com confirmar
  e "aplicar às parecidas".
- **Metas**: aporte pode mover dinheiro de uma conta (transferência ou saída fora dos totais).
- **Medidor de uso do plano** ("32 de 50") com a mesma contagem do bloqueio.
- **Open Finance** (Pluggy): conexão, sync sob demanda com cooldown, compromissos e faturas do cartão.

### Patrimônio (core-finance-service)

- Investimentos (com filtros e busca) e financiamentos (agora **editáveis**), gate `wealth_management`
  (Pro/Família). Ferramentas somente leitura para o chat.
- Antes um serviço próprio (`wealth-service`), aposentado em 2026-11-19: hoje as posições vivem no
  `core-finance-service`, com FK para instituição e conta, e uma cópia do nome da instituição.

### billing-service (planos e cobrança)

- 3 planos (FREE, PRO, FAMILY) com feature gating; nova feature `ai_chat`.
- **Trial** de 7 dias acessível por botão (Pro e Família), lembrete por e-mail até 48h antes e faixa no
  app nos dois últimos dias.
- Plano escolhido na landing chega até o pagamento (`?plan=pro|family`); downgrade com diálogo que diz o
  que muda, e quem paga pelo gateway sai ao fim do período.
- Cobrança real (Stripe/Mercado Pago) atrás de `PAYMENTS_ENABLED`, desligada. Ver bloqueadores no
  sumário.

### ai-service (IA)

- Categorização em lote com máscara de dados pessoais; insights financeiros; **chat com os dados**
  (perguntas como "quanto gastei com mercado em outubro?" respondidas com números calculados pelo
  código, não pela IA), com recusa de assuntos fora de finanças, histórico por 90 dias e limite diário.
- Provedores: Gemini, Anthropic, OpenRouter e LM Studio local (Qwen 3.5 9B).
- Sem provedor configurado, a categorização ainda cai em "Outros" sem aviso claro (débito de UX).

### notification-service

- Só **e-mail** funciona; SMS/WhatsApp/Push aparecem como "Em breve" nas Configurações (não prometem
  mais o que não existe).
- E-mails: boas-vindas, código de confirmação de e-mail, recuperação e troca de senha, trial (início e
  fim próximo), troca de plano, pagamento, orçamento estourado, meta atingida, convite de família, com o
  novo visual e logo "fw".
- Pedidos chegam por fila (Redis Stream) em vez de chamada direta: falha do serviço não perde e-mail.

### auth-service (conta e privacidade)

- Cadastro com nome, confirmação de senha e senha visível; confirmação de e-mail por código (lembrete,
  não bloqueio); recuperação de senha por código.
- LGPD completa: exportação de tudo o que o FinWise guarda e apagamento definitivo em 30 dias, com
  cancelamento da assinatura antes. Faturas ficam retidas por obrigação fiscal (prazo a definir com o
  jurídico).

### admin-service / admin-hub (operação)

- CRUD de admins, usuários, planos, features, promoções, cupons e categorias padrão, auditoria
  obrigatória, recuperação de senha do admin, sinalização do ambiente.
- O painel **já mostra MRR, assinantes, churn, ARPU e LTV** (a revisão de setembro dizia que não). O que
  falta é **funil**: ativação, conversão de trial, onde o gratuito trava.
- Sem módulo de atendimento (tickets).

### finwise-hub (usuário)

Telas: Painel, Transações, Contas, Importar, Análise, Orçamentos, Metas, Investimentos,
Financiamentos, **Chat** (em branch), **Ajuda**, Configurações, páginas legais, landing e páginas
públicas de funcionalidade pré-renderizadas para SEO (inclui Open Finance).

- Novo visual nas telas do portal, do admin e da landing (2026-11-13), com seção de confiança.
- Limite de plano com saída ("Ver planos"), telas pagas travadas na entrada com convite de upgrade,
  textos alinhados ao que o produto faz.
- Modo privacidade (ocultar valores) e formulários padronizados em diálogo central.
- Ajuda dentro do app; o cartão "Falar com o suporte" só aparece se `VITE_SUPPORT_EMAIL` estiver no
  build (o `cd.yml` ainda não passa).

## Gaps priorizados (para próximos ciclos)

| # | Gap | Situação em 2026-11-17 |
|---|---|---|
| 1 | ~~Billing real (gateway de pagamento)~~ | Implementado em 2026-09-11 atrás de flag. **Ligar** depende de I4/I5 e de rodada ao vivo (item 12). |
| 2 | ~~Contas bancárias/cartões com saldo~~ | Concluído em 2026-09-10; instituição como pai em 2026-10-13. |
| 3 | ~~Notificações de eventos de negócio~~ | Concluído em 2026-09-10; via fila desde 2026-11-12. |
| 4 | ~~Onboarding guiado~~ | Concluído em 2026-09-11. |
| 5 | ~~Metas financeiras~~ | Concluído em 2026-09-10; aporte move dinheiro desde 2026-11-15. |
| 6 | Fechar textos legais | **Aberto, bloqueador de lançamento.** 14 marcações `[REVISAR COM JURÍDICO]`; incluir a retenção fiscal de faturas na Política de Privacidade. |
| 7 | Open Finance / OFX | Pluggy implementado e decidido como ligado em prod; falta contrato/credenciais reais e conectar um banco de ponta a ponta. **OFX segue fora.** |
| 8 | ~~Recorrência automática~~ | Concluído em 2026-11-14 (fixos e parcelados). |
| 9 | Métricas de negócio no admin | **Parcial**: MRR/churn/ARPU/LTV existem; faltam funil, ativação e conversão de trial. |
| 10 | Notificações in-app / suporte no admin | Aberto (D4). Ajuda in-app com e-mail de suporte já existe. |
| 11 | ~~Direitos LGPD (export + purge)~~ | **Concluído em 2026-11-14.** |
| 12 | Cobrança com defeitos conhecidos | **Novo.** I4 e I5 confirmados no código; Bug 13 (datas de período no Stripe). Bloqueia ligar `PAYMENTS_ENABLED`. |
| 13 | Amostra de importação no gratuito (B6) | **Aberto, decisão de preço.** O gratuito ainda é digitação manual pura; o trial é hoje a única forma de ver o diferencial. |
| 14 | Integrar o trabalho em branch | **Novo.** Chat, instituições gerenciáveis, visão por fatura e conciliação não estão na `main`; conciliação falta validar com a planilha real de setembro/2026. |
| 15 | Chat com os dados: posição no plano e custo | **Novo.** Decidir em quais planos entra, limite diário e teto de custo; a recusa de assuntos fora de finanças é só regra de prompt. |
| 16 | Exigir e-mail confirmado onde importa | **Novo.** Hoje é só lembrete; convites de família e alertas podem ir para endereço não confirmado. |
| 17 | Pontas soltas das ondas | Cadastro manda 2 e-mails; topo de Transações acumula 4 botões e até 3 avisos; conta excluída segue com fixos rodando até o apagamento e não há como desfazer; login social e 2FA fora. |

## Histórico de features implementadas

### 2026-10-13 a 2026-11-17 — resumo

Detalhes de cada onda em `docs/analise-design-produto.md`; decisões técnicas em
`RELATORIO_ARQUITETURA_SISTEMA.md` e nos docs citados.

| Data | Feature | Observação |
|---|---|---|
| 2026-10-13 | Instituição como pai das contas; modo privacidade; formulários em diálogo central | Mergeados |
| 2026-11-05/13 | Open Finance via Pluggy (conexões, sync, faturas do cartão, compromissos) | `docs/open-finance.md` |
| 2026-11-12 | Recuperação de senha por código (usuário e admin) | |
| 2026-11-13 | Novo visual, marca "fw", landing com seção de confiança, SEO técnico e páginas de funcionalidade | |
| 2026-11-14 | Categorização que aprende + fila "A revisar" | |
| 2026-11-14 | Onda 1: textos honestos, valores em reais corretos, limite de plano com saída | |
| 2026-11-14 | Onda 2: botão de teste grátis, lembrete de fim do trial, plano escolhido até o pagamento, downgrade com regra | |
| 2026-11-14 | Onda 3: orçamento que vale até mudar, transferência, fixos e parcelados, painel por mês | |
| 2026-11-14 | Onda 4: LGPD completa, confirmação de e-mail, Ajuda, exportar CSV, lista no celular | |
| 2026-11-14 | Onda 5: cadastro com nome, medidor de uso, editar financiamento | |
| 2026-11-14 | Onda 6: correções da segunda varredura (código ao abrir o diálogo, exportações vencidas, CSV cortado, ano dinâmico, mensagens em pt-BR) | |
| 2026-11-15 | Onda 7: aporte em meta move dinheiro; decisões sobre Open Finance, limite por data de criação e admin fora da LGPD | |
| 2026-11-15 | Cartão de crédito: detalhes, estatísticas, patrimônio no painel; filtros de investimentos | `main` local, sem push |
| 2026-11-15 | Chat com os dados; instituições gerenciáveis; conta de investimento atrelada | Branch `feat/chat-com-dados` |
| 2026-11-16 | Visão por fatura e mês pela data da compra; conciliação da fatura com o arquivo do banco | Branches `fix/mes-pela-data-da-compra` e `feat/conciliacao-fatura` |

### 2026-09-22 — Visão familiar (dados em conjunto ou isolados)

**Motivação**: o plano Família só compartilhava o *plano* (features herdadas). Os dados financeiros
seguiam isolados por usuário, e o fluxo de convite estava quebrado: o convidado não era avisado,
não tinha como descobrir o convite, não havia listagem de membros nem como sair do grupo, e
nenhuma tela de família existia no frontend.

**Decisões de design**:
- **Privacidade por item**: `sharedWithFamily` (default `false`) em contas, orçamentos, metas
  (core-finance) e investimentos/financiamentos (patrimônio). Transação de outro membro só aparece se
  estiver numa conta compartilhada; transação sem conta é sempre privada. O saldo de uma conta
  vinculada a uma meta compartilhada só aparece se a conta também for compartilhada.
- **Somente leitura**: as escritas continuam escopadas por `{ id, userId }` — editar dado de outro
  membro retorna 404; o frontend esconde editar/excluir desses itens.
- **Parâmetro `scope`** nas leituras: `self` (padrão, comportamento antigo), `family` (tudo do
  usuário + compartilhados dos demais) ou o id de um membro (só o que ele compartilhou; 403 fora do
  grupo). Resolvido em `src/lib/data-scope.ts` de cada serviço a partir de
  `GET /internal/subscriptions/:userId/family` do billing (fonte da verdade: dono + membros `ACTIVE`,
  só enquanto o dono estiver no plano FAMILY). Billing fora do ar: `family` degrada para `self`.
- Na visão conjunta, orçamentos da mesma categoria de membros diferentes somam os limites.
- Categorias personalizadas, importações e AI insights continuam individuais.

**Arquivos principais**: billing `family.service.ts` (+ rotas `GET /subscriptions/family`,
`GET /subscriptions/family/invites`, `POST .../invites/:id/decline`, `POST .../leave`), auth
`POST /internal/users/batch` (nomes dos membros), notification template `family-invite`,
`core-finance-service/src/lib/data-scope.ts`, `wealth-service/src/lib/{data-scope,billing-service.client,internal-jwt}.ts`
(wealth passa a exigir `BILLING_SERVICE_URL` e `INTERNAL_JWT_SECRET`), finwise-hub `useFamily.ts`,
`useDataScope.tsx`, `DataScopeSelector.tsx` (seletor no cabeçalho), `OwnerBadge.tsx`,
`settings/FamilyTab.tsx` (aba "Família", aceita `?tab=family`).

**Bug corrigido junto**: cancelamento via webhook de pagamento e override de plano pelo admin só
invalidavam o cache do dono — os membros seguiam com FAMILY em cache. Agora toda mudança de plano do
dono e de composição do grupo republica `billing.plan_updated` para o grupo inteiro (o que também
invalida o cache de composição familiar no core-finance).

**Migrations** (aditivas): `20260922120000_add_shared_with_family` no core-finance e no wealth.

**Ajustes pós code review (2026-09-23)**:
- Transações (create/update/bulk) e metas agora validam no servidor que a conta pertence ao
  usuário (`src/lib/account-ownership.ts`, 400 caso contrário); os seletores de conta dos
  formulários usam `useOwnAccounts()` (sempre visão individual).
- Orçamentos na visão conjunta são agrupados pelo **nome** da categoria (mesmo critério do gasto),
  evitando gasto duplicado quando membros têm categorias personalizadas homônimas.
- Um usuário não participa de dois grupos: dono com membros não pode aceitar convite de outro
  grupo nem ser convidado, e membro ativo não pode convidar.
- Propagação de mudanças de plano/grupo centralizada em `billingService.notifyOwnerAndFamily`
  (inclui fim de trial, cancelamento, override do admin e remoção de membro).
- wealth-service não mantém mais cache local da composição familiar (sem acesso residual após saída).
- Busca de nomes de membros no auth-service dividida em lotes de 10.
- Regra explícita: compartilhar uma meta compartilha o progresso dela; o saldo completo da conta
  vinculada só aparece se a conta também for compartilhada.

### 2026-09-11 — Billing real (gateway de pagamento) com feature flag

**Motivação**: gap #1 do diagnóstico — o maior bloqueador de monetização. `updateCurrentPlan` só
trocava `planId` no banco; qualquer usuário virava PRO/FAMILY de graça, sem nenhuma cobrança real.

**Decisões de design**:
- Feature flag `PAYMENTS_ENABLED` (env do `billing-service`, default `false`): desligada, o
  comportamento é **idêntico** ao mockado de antes — nenhuma regressão, nenhuma dependência de conta em
  gateway para continuar demonstrando o produto. Ligada, upgrade para plano pago (PRO/FAMILY) pela rota
  legada `PUT /subscriptions/me/plan` passa a responder **402** `checkoutRequired: true`; downgrade
  para FREE continua funcionando (equivale a um cancelamento).
- Abstração `PaymentProvider` (`billing-service/src/lib/payments/`) com duas implementações — Stripe e
  Mercado Pago, escolhida por env `PAYMENT_PROVIDER` — para não prender a decisão comercial a um único
  gateway. Ambas via `fetch` nativo (sem SDK), mesmo padrão dos demais clients HTTP do repo.
- **Checkout hospedado** (redirect), não cartão embutido: dado de cartão nunca toca o sistema, escopo
  PCI mínimo, zero SDK novo no frontend.
- Webhook (`POST /webhooks/payments`, rota pública) valida assinatura HMAC do provider a partir do
  corpo cru — billing-service não tinha nenhum mecanismo de raw body; implementado com um parser de
  `application/json` registrado na MESMA closure Fastify da rota de webhook (não via `.register()`
  aninhado, que ficaria preso no contexto-filho por causa do encapsulamento de plugins do Fastify — bug
  real pego pelo teste unitário do parser antes de chegar à integração).
- Idempotência de webhook via `PaymentEvent.providerEventId` único: reentrega do mesmo evento é
  no-op (200, sem reprocessar). `checkout.completed` ativa o plano imediatamente (silencioso, sem
  e-mail); `invoice.paid` grava a fatura, atualiza `currentPeriodEnd` e envia o e-mail de recibo — a
  separação evita disparar dois e-mails de confirmação para o mesmo pagamento.
- Cupom aplicado de fato: validação/cálculo extraídos de `billing.service.ts` para
  `src/lib/coupon-eligibility.ts` (função pura, sem I/O) e reusados tanto pela rota legada de aplicar
  cupom quanto pelo checkout — o desconto agora reduz o valor efetivamente cobrado no gateway, não só
  um registro.
- Novos models Prisma: `CheckoutSession`, `Invoice`, `PaymentEvent`; `UserSubscription` ganhou
  `provider`/`providerCustomerId`/`providerSubscriptionId`/`currentPeriodEnd`/`cancelAtPeriodEnd`; enum
  `SubscriptionStatus` ganhou `PAST_DUE`/`CANCELED`/`INCOMPLETE`.
- `GET /billing/config` (público) expõe `{paymentsEnabled, provider}` — fonte única de verdade para o
  frontend, sem depender de uma variável `VITE_*` (que exigiria rebuild do bundle para alternar).
- Dois e-mails novos (`payment-confirmed`, `payment-failed`) no `notification-service`, mesmo padrão de
  template puro dos demais.
- `finwise-hub`: `PlanTab.tsx` (aba Plano das Configurações) ramifica o CTA de upgrade entre o fluxo
  mockado (flag off) e o redirect de checkout (flag on); nova seção "Assinatura e cobrança" com tabela
  de faturas e cancelamento via diálogo de confirmação, visível só com a flag ligada e fora do plano
  FREE. Retorno do checkout (`?checkout=success|cancel`) tratado só na própria aba, sem rota nova.
  `src/lib/api.ts` ganhou `ApiError` (com `status`/`body`) para permitir tratar códigos específicos
  como o 402, sem quebrar o `catch(error: Error)` já existente em todo o app.

**Arquivos principais**: `billing-service/src/lib/payments/` (novo — interface + Stripe + Mercado Pago
+ factory), `billing-service/src/modules/payments/` (novo — rotas/controller/schema/service/webhook raw
body), `billing-service/src/lib/coupon-eligibility.ts` (novo, extraído de `billing.service.ts`),
`billing-service/prisma/schema.prisma` (+ 2 migrations), `billing-service/src/config/env.ts` (flag +
config do gateway), `notification-service/src/templates/payment-{confirmed,failed}.template.ts` (novos),
`finwise-hub/src/hooks/useBillingPlans.ts` (+4 hooks novos), `finwise-hub/src/components/settings/PlanTab.tsx`,
`finwise-hub/src/lib/api.ts` (`ApiError`), `docker/nginx/{nginx.conf,nginx.local.conf}` (rotas
`/billing` e `/webhooks`).

**Verificação realizada**: billing-service com **203 testes unitários** (94.96%/86.97%/94.73%/95.8%
global — meus módulos novos, `lib/payments` e `modules/payments`, ficam em 93%+ de cobertura de
branches; o teto global de 90% de branches segue bloqueado por um gap **pré-existente e não
relacionado**, `internal-admin-features.service.ts` a 0% de cobertura, confirmado via `git stash` como
já quebrado antes desta sessão — fora do escopo desta entrega) + **46 testes de integração** via
Podman/WireMock (jornadas: flag off preserva 100% o comportamento antigo; checkout com e sem cupom;
assinatura de webhook inválida → 401 sem persistir; reentrega idempotente; `checkout.completed` →
`invoice.paid` → `payment.failed` → `subscription.canceled`; cancelamento pelo usuário), todos passando
sem regressão nas suítes pré-existentes (subscriptions, internal-and-family, admin-plans,
admin-promotions-coupons). notification-service com os 2 templates novos a 100% de cobertura (60 testes).
finwise-hub com **349 testes** passando, lint limpo, build de produção OK e orçamento de bundle
inalterado (152.3 KB / teto 165 KB gzip — checkout hospedado não adiciona SDK ao bundle inicial); a
suíte de cobertura do finwise-hub (`@vitest/coverage-v8`) estava com uma incompatibilidade de versão
pré-existente (`^3.2.4` travado contra `vitest@5.0.0`, já quebrada antes desta sessão) corrigida nesta
entrega (`^5.0.0`) para tornar a métrica verificável de novo; com isso, a cobertura global real do
finwise-hub ficou visível em ~73%/62%/67%/76% (bem abaixo do teto de 90% do projeto) — um débito técnico
pré-existente e generalizado (não introduzido por esta feature) que fica registrado aqui para
priorização futura, fora do escopo desta entrega.

### 2026-09-11 — Onboarding guiado

**Motivação**: gap #4 do diagnóstico — depois do cadastro o usuário caía direto num dashboard com
seis cards zerados, gráfico vazio e nenhuma direção. Não havia uma linha sequer de código de
onboarding em nenhum dos serviços.

**Decisões de design**:
- **Checklist persistente, não bloqueante**, no topo do Dashboard (rota pós-login), em vez de wizard
  obrigatório ou tour de tooltips: o usuário termina o onboarding com **dados reais** no painel, mas
  pode sair e voltar quando quiser. Cada passo abre um `Sheet` enxuto que cria o item ali mesmo.
- **Quatro passos**: conta → categorias → transação → orçamento mensal. O passo de categorias é
  **informativo** (apresenta a regra 50-30-20 e as categorias existentes, conclui com "Entendi"),
  porque as ~10 categorias raiz e suas subcategorias são **globais** (`userId = null`,
  `isSystem = true`, inseridas por SQL na migration `20260525000001_add_categories_table`) e já estão
  disponíveis no primeiro login — pedir "crie sua primeira categoria" produziria dado inútil.
- **Estado no `Profile` do auth-service** (`onboardingSteps`, `onboardingCompletedAt`,
  `onboardingDismissedAt`), exposto no `GET /auth/me` como bloco `onboarding` próprio — não como
  campos crus dentro de `profile`. `Profile` já é 1:1 com `User` e já é carregado no bootstrap da
  sessão, então o estado chega sem request adicional. `localStorage` foi descartado: faria o
  onboarding reaparecer em outro navegador e impediria medir ativação.
- **Endpoints próprios** (`POST /auth/onboarding/steps/:step` e `/dismiss`), ambos idempotentes, em
  vez de reusar `PUT /auth/me` — que tem rate limit de 10 req/hora, baixo demais para um checklist
  percorrido numa sentada. O gateway não mudou: `location /auth` já aponta para o auth-service.
- **Passo concluído = flag no servidor OU dado que já existe** (conta, transação ou orçamento), para
  o checklist não pedir a quem já usava o produto o que ele já fez. As queries de contas e orçamentos
  já são carregadas pelo Dashboard e são deduplicadas pelo React Query; só a contagem de transações
  (`GET /transactions?limit=1`, lendo `meta.total`) é consulta extra, e só enquanto o card existe.
  `/transactions/stats` não serve: cobre apenas o mês corrente e não devolve contagem.
- **Dispensa é definitiva**: `dismissedAt` tem precedência sobre qualquer passo pendente.
- Os formulários dos passos são próprios e enxutos, reaproveitando as mutations existentes
  (`useCreateAccount`, `useCreateTransaction`, `useUpsertBudget`) — as páginas grandes
  (`Accounts.tsx`, `Transactions.tsx`) não foram tocadas, conforme a regra de não decompor páginas
  durante trabalho de feature.
- Correção achada pelo teste do passo de conta: o padrão da casa (`value.replace(',', '.')`) converte
  "1.250,50" em **1,25**, porque o separador de milhar vira segundo ponto decimal. Os três passos do
  onboarding usam o novo `parseCurrencyInput()` de `src/lib/utils.ts`, que decide o papel do ponto
  pela presença da vírgula. As páginas antigas seguem com o parsing antigo (fora do escopo).

**Arquivos principais**:
- `auth-service/prisma/schema.prisma` + migration `20260911090000_add_onboarding_to_profile`.
- `auth-service/src/modules/onboarding/` — módulo novo (routes/controller/schema/service + testes).
- `auth-service/src/modules/auth/auth.service.ts` — `getAuthenticatedUserResponse` com `select`
  explícito do profile e bloco `onboarding`.
- `auth-service/src/test/integration/onboarding.test.ts` — 8 jornadas novas.
- `finwise-hub/src/hooks/useOnboarding.ts` (novo domínio), `src/components/onboarding/` (checklist,
  wizard e os 4 passos), `src/pages/Dashboard.tsx`, `src/hooks/useAuth.tsx`, `src/lib/utils.ts`.

**Verificação realizada**: auth-service com 148 testes unitários passando e cobertura 99.73%
statements (100% no módulo `onboarding` e em `auth.service.ts`), `tsc` e `npm run build` limpos;
finwise-hub com 376 testes passando (eram 330 — 28 novos entre hook, checklist, wizard e
`parseCurrencyInput`), lint com 0 erros (1 warning pré-existente em `useInvoiceUpload.ts`), build de
produção OK e carga inicial em 152.2 KB gzip contra o teto de 165 KB (o checklist entra no chunk
lazy do Dashboard, 10.6 KB gzip).

**Pendências conhecidas**:
1. **Os 8 testes de integração do auth-service não foram executados.** A VM do Podman desta máquina
   está quebrada — `podman machine start` falha com `WSL_E_DISTRO_NOT_FOUND` (a distro WSL de
   `podman-machine-default` não existe mais). Pelo mesmo motivo a migration não foi aplicada contra
   um Postgres real: o SQL foi escrito à mão no formato que o Prisma gera para colunas aditivas
   (`TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]` e dois `TIMESTAMP(3)` nullable, com precedente em
   `billing-service`), e `prisma generate` rodou. Rodar `npx prisma migrate dev` e
   `npm run test:integration` assim que houver runtime de container.
2. **Cobertura global do finwise-hub está em ~73.7% statements / ~76.5% lines, abaixo do gate de
   90%** — e isso é **anterior a esta feature**: medido com `git stash` das mudanças de onboarding, o
   número sem elas é ~73.2%/76.1%. A causa é a atualização não commitada de `@vitest/coverage-v8` de
   `^3.2.4` para `^5.0.0` (presente no working tree junto com um trabalho em andamento de
   billing/PlanTab), que conta statements de forma mais rigorosa. Registrado no roadmap do frontend.

### 2026-09-10 — Contas bancárias/cartões com saldo

**Motivação**: `Transaction.account` era um campo de texto livre, e o formulário no frontend usava uma
lista hardcoded (`Nubank`, `Itaú`, `Inter`, `XP`) sem vir de nenhuma API — estranho para um app cujo
propósito central é controle financeiro, sem saldo real nem vínculo estruturado a conta/cartão.

**Decisões de design**:
- O model `Account` foi criado no **core-finance-service** (mesmo banco de `Transaction`), não no
  `wealth-service` — porque `Transaction` é o principal consumidor e FK cross-service é inviável (bancos
  separados por microserviço). Não havia precedente de FK institucional real em nenhum lugar do sistema.
- Saldo é **calculado sob demanda** (`initialBalance` + soma de transações `status=confirmed`), não
  armazenado/incrementado a cada escrita — evita drift/concorrência, segue o padrão já usado em
  `analytics` (orçado vs. realizado, fluxo de caixa calculados via agregação, não contador persistido).
- `Transaction.accountId` (FK, `onDelete: SetNull`) é a única forma de vincular uma transação a uma
  conta — o campo legado `Transaction.account` (texto livre) foi removido por completo no mesmo dia
  (ver atualização abaixo), não há período de coexistência dos dois.
- `Account` suporta arquivamento (`archivedAt`) em vez de exclusão dura quando já tem transações
  vinculadas; exclusão dura só é permitida com zero transações (retorna 409 caso contrário).
- Nova feature-key `accounts_active` no billing-service, limitando por plano: FREE=2, PRO/FAMILY=ilimitado.

**Arquivos principais**:
- `core-finance-service/prisma/schema.prisma` — model `Account`, enum `AccountType`, FK em `Transaction`.
- `core-finance-service/src/modules/accounts/` — módulo novo completo (routes/controller/schema/service/testes).
- `core-finance-service/src/modules/transactions/` — `transaction.schema.ts`/`transaction.service.ts` ajustados para aceitar/filtrar por `accountId`.
- `billing-service/src/lib/feature-keys.ts`, `billing-service/prisma/seed.ts`, `billing-service/src/modules/billing/billing.service.ts` — feature-key `accounts_active`.
- `docker/nginx/nginx.conf` e `nginx.local.conf` — rota `/accounts` no gateway.
- `finwise-hub/src/hooks/useAccounts.ts` (novo), `finwise-hub/src/pages/Accounts.tsx` (nova página em `/accounts`), `finwise-hub/src/pages/Transactions.tsx` (contas reais em vez da lista hardcoded), `finwise-hub/src/pages/Dashboard.tsx` (card de saldo em contas), `finwise-hub/src/components/AppSidebar.tsx`, `finwise-hub/src/App.tsx`.

**Verificação realizada**: 214 testes unitários no core-finance-service + 92 no billing-service + 300
no finwise-hub, todos passando; cobertura ≥90% (statements/lines) nos três; lint limpo; build de
produção do frontend dentro do orçamento de bundle (146.3 KB / teto 165 KB gzip); fluxo completo testado
de ponta a ponta via `app.inject` contra o banco de dev real (criar conta → bloqueio no limite do plano
FREE na 3ª conta → transação vinculada → saldo calculado corretamente → exclusão bloqueada com 409
quando há transação vinculada → arquivamento funcionando → conta some da listagem padrão após arquivar).

#### Atualização (mesmo dia) — remoção completa do campo legado `Transaction.account`

A pedido explícito do usuário ("não gostaria de manter esse legado"), o campo de texto livre
`Transaction.account` foi **removido por completo** ainda no mesmo dia, em vez de mantido como
compatibilidade retroativa (decisão original do plano). Mudanças adicionais:

- Migration `drop_legacy_transaction_account`: coluna `account` (texto) removida da tabela `transactions`.
- Relação Prisma renomeada de `accountRef` para `account` (agora sempre o objeto `{id, name, type}` da
  entidade `Account` real, nunca texto livre) — em `transaction.service.ts` (list/create/update) e
  `analytics.service.ts` (`getOverview`, breakdown `spendingByInstitution` agora usa `account.name`).
- `core-finance-service/scripts/backfill-accounts.ts` **apagado** — ficou inútil sem a coluna que migrava,
  e o banco (dev, produto ainda não lançado) não tinha dados reais que dependessem dele.
- `invoice.service.ts`/`useInvoiceUpload.ts`: campo `account: 'Importado'` (rótulo fixo do preview de
  fatura, nunca persistido) removido do tipo `ParsedTransaction` — não era lido em nenhum lugar do frontend.
- `finwise-hub/src/pages/ImportInbox.tsx`: tinha um `<Select>` de banco **hardcoded e independente** do
  já corrigido em `Transactions.tsx`, gravando texto livre em cada transação do lote importado. Trocado
  para `useAccounts()` real (estado `selectedAccountId`, payload do bulk usa `accountId`); o campo
  `ImportedFile.bank` (coluna separada e legítima, não confundir com `Transaction.account`) passou a
  receber o nome da conta selecionada em vez de texto digitado.

**Atenção para quem for clonar/reverter a partir de um ponto anterior a esta atualização**: se já existir
uma base com o campo `Transaction.account` preenchido (fora deste ambiente dev), rodar um backfill
equivalente ao que foi apagado **antes** de aplicar a migration que remove a coluna — não depois.
Verificado nesta sessão: 214 testes (core-finance) + 295 (finwise-hub, cresceu com a atualização) todos
passando, cobertura mantida ≥90%, build de produção e orçamento de bundle OK.

### 2026-09-10 — Notificações transacionais por e-mail

**Motivação**: gap #3 do diagnóstico — o `notification-service` estava tecnicamente pronto (e-mail via
SMTP), mas isolado: nenhum outro microserviço o chamava, e o produto não enviava boas-vindas, confirmação
de troca de plano, aviso de trial ou alerta de orçamento estourado.

**Decisões de design**:
- Escopo fechado em apenas eventos **reativos** (sem cron/scheduler novo — essa infra não existe no
  monorepo): boas-vindas (registro no auth-service), início de trial, troca de plano (billing-service) e
  orçamento estourado (core-finance-service).
- Templates de e-mail são **funções TypeScript simples** em `notification-service/src/templates/`
  (`registry.ts` mapeia `templateKey -> (data) => {subject, html, text}`) — sem adicionar dependência de
  template engine (handlebars/mjml), seguindo o padrão do projeto de evitar libs extras. `templateKey`
  desconhecido cai em fallback silencioso para `subject`/`body` crus (log de aviso, não erro).
- `NotificationServiceClient` replicado como `src/lib/notification-service.client.ts` em
  `auth-service`/`billing-service`/`core-finance-service`: `fetch` + `x-service-token` +
  `x-correlation-id`, timeout 5s, **nunca propaga exceção** — falha de e-mail jamais derruba o fluxo de
  negócio principal.
- `idempotencyKey` determinístico por evento (ex.: `welcome:{userId}`,
  `budget-exceeded:{userId}:{categoryId}:{ano-mes}`), garantindo no-op em reentrega/concorrência.
- Orçamento estourado: `core-finance-service/src/modules/budgets/budget-alert.service.ts` (novo), casa
  por `categoryId`, cobre os 3 pontos de escrita de transação (`create`/`update`/`bulk`) e só notifica na
  **transição** de "dentro do orçamento" para "estourado" — nunca de novo em transações subsequentes já
  acima do limite. Esse padrão de "guarda de transição de estado" foi reaproveitado depois na auto-
  conclusão de metas (ver entrada de Metas financeiras abaixo).

**Arquivos principais**: `notification-service/src/templates/` (novo, `registry.ts` + 4 templates),
`auth-service|billing-service|core-finance-service/src/lib/notification-service.client.ts` (novo em cada
serviço), `core-finance-service/src/modules/budgets/budget-alert.service.ts` (novo), pontos de disparo em
`auth.service.ts` (registro), `billing.service.ts` (`activateTrial`/`updateCurrentPlan`) e
`transaction.service.ts` (hooks de create/update/bulk chamando o alerta de orçamento).

**Verificação realizada**: os 4 serviços com `test:coverage` e `test:integration` (Podman) verdes —
notification-service unit 100%/94%/100%/100% + integração 3/3 (inclui render de template real validado
via Mailpit); auth-service unit 99.67%/91.94%/100%/99.66% + integração 26/26; billing-service 102 testes
+ integração 28/28; core-finance-service 235 testes, 98%/90%/97%/99% + integração 57/57.

### 2026-09-10 — Metas financeiras (goals)

**Motivação**: gap #5 do diagnóstico — o produto tinha orçamento por categoria (mensal, recorrente,
implícito), mas nenhuma forma de declarar um objetivo com prazo e nome ("juntar R$ 20.000 para a entrada
do apartamento até dez/2027") nem acompanhar seu progresso.

**Decisões de design**:
- Quatro tipos de meta num único model `Goal`: `savings` e `debt_payoff` (progresso **manual**, via
  aportes registrados em `GoalContribution`) e `spending_limit` e `income` (progresso **derivado**,
  calculado sob demanda a partir de `Transaction` confirmadas no período, filtradas por categoria/conta —
  mesmo padrão de cálculo sob demanda já usado em `Account.balance` e em `analytics`).
- Aporte manual **não gera transação** no extrato — `GoalContribution` é um registro isolado, para não
  contaminar analytics/regra 50-30-20 nem duplicar contagem de fluxo de caixa. Vínculo opcional a uma
  `Account` expõe `linkedAccountBalance` como referência, sem substituir `currentAmount`.
- Auto-conclusão: ao registrar um aporte que atinge `targetAmount`, a meta muda para `status: completed`
  automaticamente (guarda de transição de estado, mesmo raciocínio de `notifyIfJustExceeded` em
  `budget-alert.service.ts`, para não reconcluir em aportes seguintes).
- Nova feature-key `goals_active` no billing-service, limitando por plano: FREE=2, PRO/FAMILY=ilimitado —
  contando **apenas metas com `status: active`** (metas concluídas ou arquivadas liberam vaga), mesmo
  critério usado em `accounts_active`.
- Model `Goal`/`GoalContribution` no **core-finance-service** (mesmo banco de `Transaction`/`Account`),
  pelo mesmo motivo já documentado para `Account`: os consumidores do progresso são `Transaction` e
  `Account`, e FK cross-service é inviável.
- Notificação de "meta atingida" por e-mail incluída na mesma entrega (ver atualização abaixo) —
  reaproveitando a infraestrutura de `notification-service` criada para `budget-exceeded`.

**Arquivos principais**:
- `core-finance-service/prisma/schema.prisma` — models `Goal`, `GoalContribution`, enums `GoalType`/`GoalStatus`.
- `core-finance-service/src/modules/goals/` — módulo novo completo (routes/controller/schema/service/testes).
- `core-finance-service/src/test/integration/goals.test.ts` — 15 jornadas via `app.inject` contra Postgres real.
- `billing-service/src/lib/feature-keys.ts`, `billing-service/prisma/seed.ts`, `billing-service/src/modules/billing/billing.service.ts` — feature-key `goals_active`.
- `docker/nginx/nginx.conf` e `nginx.local.conf` — rota `/goals` no gateway.
- `finwise-hub/src/hooks/useGoals.ts` (novo), `finwise-hub/src/pages/Goals.tsx` (nova página em `/goals`), `finwise-hub/src/pages/Dashboard.tsx` (card "Metas Ativas"), `finwise-hub/src/components/AppSidebar.tsx`, `finwise-hub/src/App.tsx`.

**Verificação realizada**: 284 testes unitários no core-finance-service (49 novos do módulo goals — 1
falha pré-existente e não relacionada em `transaction.service.test.ts` confirmada antes e depois desta
mudança via `git stash`) + 15 testes de integração de goals (72 no total da suíte, via Podman/WireMock) +
102 no billing-service + 330 no finwise-hub (12 de comportamento da página Goals), todos passando;
cobertura ≥90% nos três (core-finance 99.35%/95.57% no módulo novo, finwise-hub subiu de 90.55% para
91.14% global); lint limpo; build de
produção do frontend dentro do orçamento de bundle (146.4 KB / teto 165 KB gzip — página `/goals` é
lazy-loaded, não entra na carga inicial); seed do billing-service rodado contra o banco real confirmando
`goals_active` = FREE:2, PRO:ilimitado, FAMILY:ilimitado. Jornadas de integração cobrem: criar meta →
aportar → progresso calculado → aporte final → auto-conclusão → vaga liberada no limite FREE → 3ª meta
ativa bloqueada com 402 → meta `spending_limit` refletindo transações reais da categoria (ignorando
pendentes e outras categorias) → arquivar/reativar → excluir com contribuições removidas em cascata →
404/409 nos caminhos de negação → e-mail de meta atingida (ver atualização abaixo).

#### Atualização (mesmo dia) — e-mail de "meta atingida"

A pedido explícito do usuário, a notificação de meta atingida (deixada fora do escopo inicial) foi
implementada ainda no mesmo dia, reaproveitando a infraestrutura de `notification-service` criada para
`budget-exceeded` (ver histórico "Notificações transacionais por e-mail" acima).

- Novo template `notification-service/src/templates/goal-reached.template.ts` (função pura
  `(data) => {subject, html, text}`), registrado em `EMAIL_TEMPLATE_REGISTRY` como `goal-reached`.
- Novo `core-finance-service/src/modules/goals/goal-alert.service.ts`, espelhando
  `budget-alert.service.ts`: resolve o e-mail do usuário via `getInternalUserById` (auth-service) e chama
  `notificationServiceClient.sendTransactionalEmail`, com `idempotencyKey: goal-reached:{userId}:{goalId}`.
  Diferente do alerta de orçamento (que tem janela mensal e precisa de guarda de transição para não
  duplicar em meses diferentes), o e-mail de meta é um evento único na vida da meta — a própria
  `idempotencyKey` sem dimensão de tempo já garante que nunca é reenviado, mesmo assim mantida uma guarda
  de transição de estado (só dispara quando o status realmente muda para `completed`) para evitar chamadas
  HTTP redundantes.
- Disparado em dois pontos do `goal.service.ts`: na auto-conclusão de `addContribution` (quando o aporte
  atinge o alvo) e na conclusão manual via `POST /goals/:id/complete` (que passou a buscar o estado
  anterior da meta antes de atualizar, para saber se é uma transição real ou uma reconfirmação).

**Arquivos principais**: `notification-service/src/templates/goal-reached.template.ts` (+ teste),
`notification-service/src/templates/registry.ts` (+ `registry.test.ts`),
`core-finance-service/src/modules/goals/goal-alert.service.ts` (novo, + teste),
`core-finance-service/src/modules/goals/goal.service.ts` (pontos de disparo em `complete`/`addContribution`).

**Verificação realizada**: notification-service com cobertura 100% em todos os arquivos de template
(unit + integração, `test:coverage`/`test:integration` verdes); core-finance-service com os 2 novos
testes de integração (jornada "alerta de meta atingida por e-mail": aporte que atinge o alvo dispara 1
e-mail e aportes seguintes não repetem; conclusão manual dispara 1 e-mail e reconfirmar não repete) mais
os testes unitários novos do `goal-alert.service.ts` e dos pontos de disparo em `goal.service.ts`.

## Plano de ação recomendado (próximos ciclos)

### Próximo ciclo: lançamento público

1. Fechar os textos jurídicos (gap 6), incluindo o prazo de retenção fiscal de faturas.
2. Corrigir I4/I5 e fazer a rodada ao vivo de cobrança com Stripe ou Mercado Pago (gap 12); só então
   ligar `PAYMENTS_ENABLED`.
3. Integrar na `main` o trabalho em branch (gap 14), validando a conciliação com a planilha real.
4. Fechar contrato/credenciais da Pluggy e conectar um banco de ponta a ponta, ou tirar o Open Finance
   dos textos públicos até lá (gap 7).
5. Passar `VITE_SUPPORT_EMAIL` no `cd.yml` para o contato da Ajuda aparecer em produção.

### Ciclo seguinte: conversão e retenção

1. Decidir a amostra de importação no gratuito (gap 13) e a posição do chat nos planos (gap 15).
2. Funil no admin: ativação (onboarding concluído, primeira importação), conversão de trial, onde o
   gratuito bate no limite (gap 9).
3. Notificações dentro do app e resumo mensal por e-mail (gap 10).
4. Exigir e-mail confirmado para convites de família (gap 16).

### Ciclo seguinte: diferenciação

1. Importação OFX.
2. Chat com os dados aberto a todos os planos pagos, com métricas de uso.
3. Login social e 2FA.
