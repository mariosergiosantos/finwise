# Correção dos bugs do E2E — Fases 1 a 4 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir os bugs 1, 2, 3, 4, 5, 6, 7, 9, 10 e 11 achados pelo pacote `e2e/`, cada um com um teste que reproduz o bug antes da correção, até os testes `@bug` correspondentes ficarem verdes.

**Architecture:** As correções ficam em cada microsserviço, na ordem billing (Fase 1), core-finance (Fase 2), ai-service (Fase 3) e patrimônio (Fase 4: billing, wealth e finwise-hub). Não há serviço novo. A Fase 5 (LGPD: exportação, purge e bug 12) tem um plano próprio, que vem depois deste.

**Tech Stack:** Node 22, TypeScript, Fastify 5, Prisma, Zod, Jest (unitário e integração via Podman + WireMock), React 18 + Vitest (finwise-hub), Playwright (e2e).

**Spec:** `C:\Users\mario\.claude\plans\vamos-pensar-no-escopo-typed-clover.md` (visão geral aprovada em 2026-09-24). Este documento é o desdobramento das Fases 1 a 4 em tarefas; a Fase 0 (DNS do build no Podman) já foi concluída no commit anterior da branch.

## Global Constraints

- Branch/worktree: `worktree-fix-bugs-e2e-2026-09-24` em `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`. Nunca trabalhar no checkout principal.
- Migrations são só aditivas (expand/contract).
- Cada correção começa por um teste que falha (RED) e só depois vem a implementação (GREEN).
- Cobertura: billing, core-finance, wealth e notification ≥ 90% global; ai-service com branches ≥ 80% e o resto ≥ 90% (`jest.config.js` de cada um). No finwise-hub, ver o ruling F4-3.
- Toda mensagem de commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Os containers de dev de auth, billing, core-finance, ai e notification rodam com `E2E_NODE_ENV=integration-test`. O wealth e o admin rodam sem essa variável.
- O E2E roda sem Stripe (`E2E_SEM_PAGAMENTO=1`). A prova ao vivo dos bugs 1, 3 e 4 fica para quando o Stripe estiver configurado.
- As fases são executadas **em sequência**, 1 → 2 → 3 → 4. Duas delas mexem nos mesmos arquivos:
  - `ai-service/src/lib/billing-service.client.ts`: a Fase 1 amplia o enum de status e a Fase 3 acrescenta `invalidateCache`;
  - `core-finance-service/src/modules/transactions/transaction.service.ts` `processUpload`: a Fase 2 corrige o bug 5 e a Tarefa 3.10 manda `userId` ao `/internal/extract`.

## Rulings consolidados (conflitos que os redatores apontaram, já decididos)

- **F1-1:** `ensureSubscription(userId)` é **público** no `billingService`, porque `internal-admin-users.service.ts` (outra classe) também o chama.
- **F1-2:** o e-mail do trial usa um rótulo fixo por tipo de plano (`TRIAL_PLAN_LABEL`: `PRO → 'Pro'`, `FAMILY → 'Família'`), não `plan.name`. O seed chama o PRO de `'Pro ✦'`, o que quebraria o assunto exato que o E2E espera. A mensagem HTTP do controller continua usando `plan.name`.
- **F1-3 (novo, do controlador):** no bug 4, se o provedor responder que a assinatura não existe (Stripe 404, já cancelada fora do app), trate como cancelada e siga com o downgrade. Só responda 502 em erro de rede, timeout ou 5xx. Isso entra na tarefa do bug 4, com um teste unitário a mais para o caso 404. Sem essa regra, o usuário ficaria preso num plano que ninguém cobra mais.
- **F2-1:** a Tarefa 2.0 corrige o `core-finance-service/jest.setup.ts`, que define `AI_SERVICE_URL` quando o `env.ts` exige `IA_SERVICE_URL`. Hoje isso quebra toda suíte que importa o app sem `.env`.
- **F2-2:** o teste do consentimento no upload é um teste de rota com `app.inject` (`transaction.upload.routes.test.ts`), seguindo o padrão local de `analytics.routes.test.ts`, e não um unitário do controller.
- **F3-1:** a correção do bug 9 faz o E2E de insights dar 403, porque o `aiProcessing` nasce `false`. Por isso a Tarefa 3.12 antecipa da Fase 6 a chamada a `consentirIa` nos testes "insights de IA" e "(bug 7)". A remoção das tags `@bug` continua na Fase 6.
- **F3-2:** `POST /internal/financial-insights` passa a validar o `userId`. Sem isso, um body sem `userId` executa um `deleteMany` sem filtro e apaga os insights de todos os usuários.
- **F3-3:** resposta de IA sem array ou com JSON malformado também vira `InvalidAiResponseError` (502), não só o caso "nenhum item válido".
- **F3-4:** a Tarefa 3.10 toca o core-finance, porque o `/internal/extract` passa a receber `userId`. No deploy, o core-finance sobe antes do ai-service.
- **F4-1:** a feature `wealth_management` usa o UUID `f0000000-0000-4000-8000-000000000009`. O do plano visão geral (`...-0000-0000-...`) tem versão 0 e é recusado pelo `z.string().uuid()` do Zod 4 nos schemas de admin.
- **F4-2:** a migration se chama `20260925000000_add_wealth_management_feature`, com 14 dígitos.
- **F4-3:** finwise-hub: o `vitest.config.ts` tem piso de 74/76, a dívida já documentada. O critério aqui é que os thresholds passem, a cobertura global não caia e cada arquivo tocado fique com ≥ 90%.

## Review Focus

- **Prova ao vivo dos bugs 1, 3 e 4:** sem Stripe configurado, esses bugs só têm testes unitários e de integração. O formato real do evento do Stripe pode diferir das fixtures, por isso a resolução pelo `providerSubscriptionId` no banco é a rede de segurança.
- **Propagação de plano:**
  - O billing guarda as features em cache por 300 s. O ai-service só passa a invalidar esse cache depois da Fase 3.
  - O wealth não tem cache, então cada request consulta o billing.
  - Qualquer asserção logo após uma mudança de plano precisa de poll no E2E.
- **Ordem de deploy:** o ai-service passa a exigir `userId` no `/internal/extract` (Tarefa 3.10), então precisa subir depois do core-finance.
- **Trial FAMILY vencido:** os membros não podem herdar o plano. A correção está em `applyFamilyAccess`, e o cache de 300 s dos membros não é invalidado quando o trial do dono vence.
- **`.env` no worktree:** as tarefas 1.0, 2.0, 3.0 e 4.x copiam os `.env` do checkout principal, porque são gitignored. Nunca commitá-los.

---

## Fase 1 — billing-service (bugs 2, 10, 3, 1, 4)

> **Para agentes executores:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** corrigir no billing-service os bugs 2 (usuário novo sem `UserSubscription`), 10 (trial só do PRO), 3 (`PAST_DUE` quebra a resposta), 1 (faturas do Stripe atual ignoradas) e 4 (voltar para FREE continua cobrando), com TDD e cobertura ≥ 90%.

**Arquitetura:** tudo fica dentro do billing-service, sem chamada nova entre serviços. A assinatura FREE nasce sob demanda (`ensureSubscription`). O grupo familiar ganha um helper único (`ensureFamilyGroup`). O trial aceita `planType`. Os schemas de resposta passam a aceitar todos os status. O webhook resolve o usuário também pelo `providerSubscriptionId`. O downgrade para FREE cancela no gateway antes de mexer no banco. O notification-service só ganha `planName` no template de trial. auth, core-finance e ai só ajustam tipos.

**Tech stack:** Node 22, TypeScript, Fastify 5, fastify-type-provider-zod 6, Zod 4, Prisma 7, Jest 30 + ts-jest, WireMock/Podman (integração), Playwright (E2E).

**Spec:** `C:\Users\mario\.claude\plans\vamos-pensar-no-escopo-typed-clover.md`, seção "Fase 1" e o topo com as regras. O executor lê os dois documentos.

**Convenções deste documento:**
- Caminhos relativos à raiz do worktree `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`.
- Os comandos `npm` rodam **no diretório do serviço** indicado (ex.: `cd billing-service`). No PowerShell, se `npm` for bloqueado pela execution policy, use `npm.cmd`.
- As linhas citadas em **Modify** são as do arquivo **antes** da Fase 1. Depois de uma tarefa anterior mexer no arquivo, localize o trecho pelo código citado.
- `npm run test:integration -- <arquivos>` sobe Postgres/Redis/WireMock via Podman (`scripts/test-integration-podman.sh` repassa os argumentos ao Jest). A `podman machine` precisa estar ligada (`podman machine start`).

## ⚠️ Conflito com o plano

1. **`ensureSubscription` não pode ser privado.** O plano pede um "método privado" e também manda chamá-lo no cupom aplicado pelo admin (`internal-admin-users.service.ts`), que é outra classe. **Ajuste mínimo:** `ensureSubscription(userId): Promise<void>` é método **público** de `BillingService` (Tarefa 1.1).
2. **`planName` do e-mail não pode ser o `plan.name`.** O seed (`billing-service/prisma/seed.ts:122`) chama o PRO de `'Pro ✦'`. Com `planName = plan.name`, o assunto viraria `Seu trial Pro ✦ de 7 dias comecou`, e o E2E do bug 2, que a verificação da fase exige verde, espera exatamente `Seu trial Pro de 7 dias comecou` (`e2e/src/tests/billing-variacoes.spec.ts`, `toContain` sobre a lista de assuntos). **Ajuste mínimo:** o billing manda em `templateData.planName` um rótulo fixo por tipo, `TRIAL_PLAN_LABEL = { PRO: 'Pro', FAMILY: 'Família' }`. O mesmo rótulo entra no subject e na mensagem `Plano ${rótulo} não disponível.`. A mensagem de sucesso do controller continua com `plan.name`, como o plano pede (Tarefa 1.5).

Ajustes menores, que não mudam decisão:
- No bug 4, o `select` de `updateCurrentPlan` ganha só `providerSubscriptionId`, que é o único dos cinco campos que a regra lê. Os cinco continuam sendo limpos no `upsert`.
- O `ensureFamilyGroup` usa `upsert` com `maxMembers: 4` também no convite. Antes, o convite fazia `findUnique` e depois `create`. O efeito é o mesmo, porque `maxMembers` é sempre 4 no código.
- O `ensureSubscription` ignora a violação de unique (P2002) de duas requisições simultâneas do mesmo usuário novo. Por isso o helper `isUniqueConstraintError` sai de `payment.service.ts` para `src/lib/prisma-errors.ts`.

## Global Constraints

- Migrations só aditivas (expand/contract). Esta fase não cria migration.
- Cobertura mínima de 90% (statements, branches, functions, lines) por serviço, conforme `jest.config.js`: `npm run test:coverage`.
- Cada correção começa por um teste que reproduz o bug: RED, depois GREEN.
- Cada commit termina com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `billing.service.ts` nunca importa `payment.service.ts` (import circular). O gateway vem direto de `src/lib/payments/provider-factory.ts`.
- Nada de chamada nova do auth-service para o billing-service (bug 2).
- `PAST_DUE` mantém as features do plano (carência). O acesso não muda.
- Um único trial por usuário (`hadTrial`), de qualquer plano.
- Body de `POST /subscriptions/trial` opcional. Sem body, o trial é do PRO.
- Downgrade para FREE com gateway: cancela na hora (`cancelSubscription(id, false)`). Se o gateway falhar, responde 502 e não faz o downgrade.
- Não registre em log tokens, secrets nem dados pessoais.

## Review Focus

1. **`POST /subscriptions/trial` sem body ou com `{}`:** quem já chamava sem body continua ganhando o trial do Pro. Teste na Tarefa 1.5 (integração com `payload: {}` e o teste existente sem payload).
2. **`planType` inválido no trial (`'FREE'`, `'GOLD'`):** 400, sem criar assinatura nem consumir o trial. Teste na Tarefa 1.5 (integração).
3. **Dois cliques em "ativar trial" de um usuário novo:** nenhum 500 e uma única linha de `UserSubscription`. Teste na Tarefa 1.1 (unitário do P2002 e integração com `Promise.all`).
4. **Membro de um dono em trial Família ainda válido:** continua herdando FAMILY. Só o trial vencido corta a herança. Teste na Tarefa 1.6 (unitário "keeps passing FAMILY").
5. **Webhook `customer.subscription.deleted` que chega depois do cancelamento imediato do bug 4:** 200 e o usuário continua no FREE, sem erro nem reentrega. Teste na Tarefa 1.11 (integração).

Registrar, fora do escopo desta fase: se a assinatura já não existir no Stripe (cancelada pelo painel, com o webhook perdido), o `DELETE` responde 404, a regra do bug 4 responde 502 e o usuário fica preso no plano pago. Avaliar na Fase 6, com o Stripe real, se 404 do gateway deve contar como cancelado.

## Mapa de arquivos

| Arquivo | Responsabilidade | Tarefas |
|---|---|---|
| `billing-service/src/lib/prisma-errors.ts` (novo) | `isUniqueConstraintError` | 1.1 |
| `billing-service/src/modules/billing/billing.service.ts` | `ensureSubscription`, `ensureFamilyGroup`, trial por plano, herança familiar, downgrade com gateway | 1.1, 1.4, 1.5, 1.6, 1.11 |
| `billing-service/src/modules/billing/billing.schema.ts` | `activateTrialBodySchema`, status completo | 1.5, 1.7 |
| `billing-service/src/modules/billing/billing.routes.ts` | body do trial, 502 do downgrade | 1.5, 1.11 |
| `billing-service/src/modules/billing/billing.controller.ts` | mensagem do trial, 502 | 1.5, 1.11 |
| `billing-service/src/modules/internal/internal-subscriptions.routes.ts` | status completo | 1.7 |
| `billing-service/src/modules/internal-admin/internal-admin-users.service.ts` | cupom do admin cria a assinatura | 1.2 |
| `billing-service/src/modules/payments/payment.service.ts` | `ensureFamilyGroup`, resolver usuário pela assinatura | 1.1, 1.4, 1.10 |
| `billing-service/src/lib/payments/stripe.provider.ts` | formato atual das faturas do Stripe | 1.9 |
| `billing-service/src/lib/payments/payment-provider.interface.ts` | docstring de `userId` | 1.10 |
| `notification-service/src/templates/trial-started.template.ts` e `short-text/trial-started.short.template.ts` | `planName` com default `Pro` | 1.3 |
| `auth-service/src/modules/auth/plan.types.ts`, `core-finance-service/src/lib/billing-service.client.ts`, `ai-service/src/lib/billing-service.client.ts` e os helpers WireMock de auth e core-finance | tipos de status | 1.8 |

---

### Tarefa 1.0: Preparar o worktree

O worktree não tem `node_modules` nem `.env`, que o git ignora. Sem isso nenhum teste roda e o container não sobe.

**Files:**
- Create (cópias locais, fora do git): `billing-service/.env`, `notification-service/.env`, `e2e/.env`

**Interfaces:**
- Consumes: nada.
- Produces: dependências instaladas em `billing-service`, `notification-service`, `auth-service`, `core-finance-service`, `ai-service`, `e2e` e na raiz; baseline verde.

- [ ] **Passo 1: Copiar os `.env` do checkout principal**

Da raiz do worktree, no PowerShell:

```powershell
Copy-Item C:\Users\mario\projetos\financas\billing-service\.env billing-service\.env
Copy-Item C:\Users\mario\projetos\financas\notification-service\.env notification-service\.env
Copy-Item C:\Users\mario\projetos\financas\e2e\.env e2e\.env
```

Esperado: nenhum erro. Confirme com `git status --short`. Os três arquivos não devem aparecer, porque são ignorados.

- [ ] **Passo 2: Instalar dependências**

```powershell
npm ci
cd billing-service; npm ci; cd ..
cd notification-service; npm ci; cd ..
cd auth-service; npm ci; cd ..
cd core-finance-service; npm ci; cd ..
cd ai-service; npm ci; cd ..
cd e2e; npm ci; cd ..
```

Esperado: cada `npm ci` termina sem erro. O `postinstall` roda `prisma generate` nos serviços.

- [ ] **Passo 3: Baseline**

```powershell
cd billing-service; npm test; cd ..
cd notification-service; npm test; cd ..
```

Esperado: PASS nas duas suítes. Se algo já falhar aqui, pare e reporte: não é regressão desta fase.

Sem commit nesta tarefa.

---

### Tarefa 1.1: Bug 2 — `ensureSubscription` no trial e no cupom do usuário

**Files:**
- Create: `billing-service/src/lib/prisma-errors.ts`
- Create: `billing-service/src/lib/prisma-errors.test.ts`
- Modify: `billing-service/src/modules/billing/billing.service.ts`: imports (`:1-13`), novo método depois de `getFeatureLimit` (`:144-148`), `activateTrial` (`:150-153`), `applyCoupon` (`:441-443`)
- Modify: `billing-service/src/modules/payments/payment.service.ts:41-43`, que passa a usar o helper do `lib`
- Test: `billing-service/src/modules/billing/billing.service.test.ts`
- Test: `billing-service/src/test/integration/subscriptions.test.ts:141-250` (tira o contorno `PUT FREE`) e o bloco "aplicar cupom"

**Interfaces:**
- Consumes: nada.
- Produces:
  - `export function isUniqueConstraintError(err: unknown): boolean` em `src/lib/prisma-errors.ts`
  - `BillingService.ensureSubscription(userId: string): Promise<void>` (público), usado pelas Tarefas 1.2 e 1.5

- [ ] **Passo 1: Escrever os testes unitários que falham**

Crie `billing-service/src/lib/prisma-errors.test.ts`:

```ts
import { isUniqueConstraintError } from './prisma-errors';

describe('isUniqueConstraintError', () => {
  it('reconhece só o código P2002 do Prisma', () => {
    expect(isUniqueConstraintError({ code: 'P2002' })).toBe(true);
    expect(isUniqueConstraintError({ code: 'P2025' })).toBe(false);
    expect(isUniqueConstraintError(new Error('db down'))).toBe(false);
    expect(isUniqueConstraintError(null)).toBe(false);
  });
});
```

Em `billing-service/src/modules/billing/billing.service.test.ts`, acrescente estes testes dentro do `describe('BillingService', ...)`, logo antes do `});` final (linha 1109):

```ts
  describe('ensureSubscription (bug 2)', () => {
    it('creates the FREE subscription when the user has none, keeping an existing row untouched', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});

      await service.ensureSubscription('new-user');

      expect(prisma.plan.findUnique).toHaveBeenCalledWith({
        where: { type: PlanType.FREE },
        select: { id: true },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith({
        where: { userId: 'new-user' },
        create: {
          userId: 'new-user',
          planId: 'plan-free',
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: false,
        },
        update: {},
      });
    });

    it('skips the creation when the FREE plan is not seeded', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

      await service.ensureSubscription('new-user');

      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
    });

    it('ignores a concurrent creation of the same subscription (unique constraint)', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockRejectedValue({ code: 'P2002' });

      await expect(service.ensureSubscription('new-user')).resolves.toBeUndefined();
    });

    it('rethrows unexpected errors while creating the subscription', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.ensureSubscription('new-user')).rejects.toThrow('db down');
    });

    it('creates the FREE subscription on demand before activating the trial of a brand-new user', async () => {
      let created = false;
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.type === PlanType.FREE
          ? { id: 'plan-free' }
          : { id: 'plan-pro', type: PlanType.PRO, name: 'Pro', isActive: true }
      ));
      (prisma.userSubscription.upsert as jest.Mock).mockImplementation(async () => {
        created = true;
        return {};
      });
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (
        created ? { userId: 'new-user', hadTrial: false, status: SubscriptionStatus.ACTIVE } : null
      ));
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      const result = await service.activateTrial('new-user');

      expect(result.success).toBe(true);
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({
        where: { userId: 'new-user' },
        data: expect.objectContaining({ planId: 'plan-pro', status: SubscriptionStatus.TRIAL, hadTrial: true }),
      });
    });

    it('creates the FREE subscription on demand before applying a coupon for a brand-new user', async () => {
      let created = false;
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockImplementation(async () => {
        created = true;
        return {};
      });
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (created
        ? {
            id: 'subscription-new',
            userId: 'new-user',
            planId: 'plan-free',
            plan: { id: 'plan-free', price: { valueOf: () => 0 } },
          }
        : null));
      (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        id: 'coupon-1',
        code: 'WELCOME',
        isRevoked: false,
        maxUses: null,
        currentUses: 0,
        restrictedToUserId: null,
        expiresAt: null,
        promotionId: 'promotion-1',
        promotion: {
          id: 'promotion-1',
          name: 'Boas-vindas',
          status: PromotionStatus.ACTIVE,
          startsAt: new Date(Date.now() - 1_000),
          expiresAt: null,
          applicablePlanId: null,
          maxRedemptions: null,
          currentRedemptions: 0,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: { valueOf: () => 10 },
        },
      });
      (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
      (prisma.coupon.update as jest.Mock).mockResolvedValue({});
      (prisma.promotion.update as jest.Mock).mockResolvedValue({});

      await expect(service.applyCoupon('new-user', 'welcome')).resolves.toMatchObject({
        success: true,
        couponCode: 'WELCOME',
      });

      expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'new-user', subscriptionId: 'subscription-new' }),
      });
    });
  });
```

- [ ] **Passo 2: Ajustar os testes de integração**

Em `billing-service/src/test/integration/subscriptions.test.ts`:

(a) No teste `'ativa trial de 7 dias uma vez e bloqueia a segunda (409)'`, **apague** as linhas 154-160:

```ts
    // precisa existir uma assinatura para ativar trial
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'FREE' },
    });
```

(b) No teste `'notifica tambem por SMS quando o usuario tem o canal habilitado com telefone'`, **apague** as linhas 214-219:

```ts
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'FREE' },
    });
```

(c) No fim do `describe('Jornada usuário: trial', ...)`, antes do `});` da linha 250, acrescente:

```ts
  it('dois pedidos simultâneos de trial de um usuário novo não quebram e criam uma linha só', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) }),
      app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) }),
    ]);

    expect([a.statusCode, b.statusCode]).toContain(201);
    expect([201, 409]).toEqual(expect.arrayContaining([a.statusCode, b.statusCode]));
    expect(await prisma.userSubscription.count({ where: { userId: user.userId } })).toBe(1);
  });
```

(d) No fim do `describe('Jornada usuário: aplicar cupom', ...)`, antes do `});` da linha 337, acrescente:

```ts
  it('aplica cupom para usuário novo sem assinatura prévia e cria a linha FREE', async () => {
    const plans = await setupActiveCoupon({ code: 'NOVO50' });
    const user = makeUser(app);

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/coupon/apply',
      headers: authHeader(user.token),
      payload: { couponCode: 'novo50' },
    });

    expect(res.statusCode).toBe(201);
    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub).toMatchObject({ planId: plans.free, status: 'ACTIVE', hadTrial: false });
  });
```

- [ ] **Passo 3: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/lib/prisma-errors.test.ts src/modules/billing/billing.service.test.ts
```

Esperado: FAIL. `prisma-errors.test.ts` não compila (`Cannot find module './prisma-errors'`). Em `billing.service.test.ts`, o ts-jest acusa `TS2339: Property 'ensureSubscription' does not exist on type 'BillingService'`.

```powershell
npm run test:integration -- src/test/integration/subscriptions.test.ts
```

Esperado: FAIL nos dois testes de trial (`expect(first.statusCode).toBe(201)` recebe 409, porque a resposta é "Assinatura não encontrada."), no teste de pedidos simultâneos (os dois recebem 409) e no cupom de usuário novo (recebe 404).

- [ ] **Passo 4: Implementar o mínimo**

Crie `billing-service/src/lib/prisma-errors.ts`:

```ts
/** Violação de unique do Prisma (P2002): outra operação criou a mesma linha primeiro. */
export function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'P2002');
}
```

Em `billing-service/src/modules/payments/payment.service.ts`, apague a função local das linhas 41-43:

```ts
function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'P2002');
}
```

e acrescente o import, logo depois de `import { prisma } from '../../lib/prisma';`:

```ts
import { isUniqueConstraintError } from '../../lib/prisma-errors';
```

Em `billing-service/src/modules/billing/billing.service.ts`:

(a) Acrescente o import, logo depois de `import { prisma } from '../../lib/prisma';`:

```ts
import { isUniqueConstraintError } from '../../lib/prisma-errors';
```

(b) Acrescente o método logo depois de `getFeatureLimit` (fecha na linha 148):

```ts
  /**
   * O cadastro (auth-service) não cria a assinatura no billing: a linha nasce aqui, no
   * plano FREE, na primeira ação que precisa dela (trial, cupom). `update: {}` preserva uma
   * linha que já exista. Sem o plano FREE semeado não há o que criar, e o chamador segue
   * para o próprio 404.
   */
  async ensureSubscription(userId: string): Promise<void> {
    const freePlan = await prisma.plan.findUnique({
      where: { type: PlanType.FREE },
      select: { id: true },
    });

    if (!freePlan) {
      return;
    }

    try {
      await prisma.userSubscription.upsert({
        where: { userId },
        create: {
          userId,
          planId: freePlan.id,
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: false,
        },
        update: {},
      });
    } catch (err) {
      // Dois pedidos do mesmo usuário novo podem disputar a criação: quem perde encontra a
      // linha criada pelo outro, que é justamente o que precisava.
      if (!isUniqueConstraintError(err)) {
        throw err;
      }
    }
  }
```

(c) Em `activateTrial`, acrescente a primeira linha do corpo, antes de `const subscription = await prisma.userSubscription.findUnique({ where: { userId } });` (linha 153):

```ts
    await this.ensureSubscription(userId);

```

(d) Em `applyCoupon`, entre `const normalizedCode = couponCode.trim().toUpperCase();` (linha 441) e `return prisma.$transaction(async (tx) => {` (linha 443), acrescente:

```ts
    await this.ensureSubscription(userId);

```

`cancelSubscription` (em `payment.service.ts`) não muda. Sem linha, continua respondendo 404, que é o correto.

- [ ] **Passo 5: Rodar e ver passar**

```powershell
npm test -- src/lib/prisma-errors.test.ts src/modules/billing/billing.service.test.ts src/modules/payments/payment.service.test.ts
npm run test:integration -- src/test/integration/subscriptions.test.ts
npm run typecheck
```

Esperado: PASS em todas as suítes e o typecheck sem erros.

- [ ] **Passo 6: Commit**

```powershell
git add src/lib/prisma-errors.ts src/lib/prisma-errors.test.ts src/modules/billing/billing.service.ts src/modules/billing/billing.service.test.ts src/modules/payments/payment.service.ts src/test/integration/subscriptions.test.ts
git commit -m @'
fix(billing): cria a assinatura FREE sob demanda no trial e no cupom (bug 2)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.2: Bug 2 — cupom aplicado pelo admin em usuário sem assinatura

**Files:**
- Modify: `billing-service/src/modules/internal-admin/internal-admin-users.service.ts:72-75`
- Test: `billing-service/src/modules/internal-admin/internal-admin.service.test.ts` (mock `:54-58` e o `describe('InternalAdminUsersService')`)
- Test: `billing-service/src/test/integration/internal-and-family.test.ts` (`describe('Jornada admin: gestão de assinatura de usuário')`)

**Interfaces:**
- Consumes: `BillingService.ensureSubscription(userId: string): Promise<void>` (Tarefa 1.1).
- Produces: nada novo.

- [ ] **Passo 1: Escrever os testes que falham**

Em `billing-service/src/modules/internal-admin/internal-admin.service.test.ts`, troque o mock das linhas 54-58:

```ts
jest.mock('../billing/billing.service', () => ({
  billingService: {
    notifyOwnerAndFamily: jest.fn(),
  },
}));
```

por:

```ts
jest.mock('../billing/billing.service', () => ({
  billingService: {
    notifyOwnerAndFamily: jest.fn(),
    ensureSubscription: jest.fn(),
  },
}));
```

No `describe('InternalAdminUsersService', ...)`, logo depois do teste `'applies a fixed amount coupon to user subscription by admin'` (termina na linha 662), acrescente:

```ts
  it('creates the FREE subscription on demand before an admin applies a coupon to a brand-new user', async () => {
    let created = false;
    (billingService.ensureSubscription as jest.Mock).mockImplementation(async () => {
      created = true;
    });
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (created
      ? { id: 'sub-new', userId: 'new-user', planId: 'plan-free', plan: { id: 'plan-free', price: { valueOf: () => 0 } } }
      : null));
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE10',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: '10 OFF',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
    (prisma.coupon.update as jest.Mock).mockResolvedValue({});
    (prisma.promotion.update as jest.Mock).mockResolvedValue({});

    const result = await service.applyCouponByAdmin('new-user', 'save10');

    expect(billingService.ensureSubscription).toHaveBeenCalledWith('new-user');
    expect(result.couponCode).toBe('SAVE10');
    expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'new-user', subscriptionId: 'sub-new' }),
    });
  });
```

Em `billing-service/src/test/integration/internal-and-family.test.ts`, no fim do `describe('Jornada admin: gestão de assinatura de usuário', ...)`, antes do `});` da linha 134, acrescente:

```ts
  it('aplica cupom por admin em usuário sem assinatura prévia e cria a linha FREE', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    const promotion = await prisma.promotion.create({
      data: {
        name: 'AdminPromoNovo',
        discountType: 'FIXED_AMOUNT',
        discountValue: 5,
        startsAt: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        isPublic: false,
        createdByAdminId: '00000000-0000-0000-0000-000000000000',
      },
    });
    await prisma.coupon.create({ data: { promotionId: promotion.id, code: 'ADMINNOVO' } });

    const res = await app.inject({
      method: 'POST',
      url: `/internal/admin/users/${userId}/subscription/coupon`,
      headers: internalServiceHeader('admin-service'),
      payload: { couponCode: 'ADMINNOVO' },
    });

    expect(res.statusCode).toBe(201);
    const sub = await prisma.userSubscription.findUnique({ where: { userId } });
    expect(sub).toMatchObject({ planId: plans.free, status: 'ACTIVE' });
  });
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/internal-admin/internal-admin.service.test.ts
npm run test:integration -- src/test/integration/internal-and-family.test.ts
```

Esperado: FAIL no unitário novo, com a rejeição `Assinatura não encontrada.` (statusCode 404) e `ensureSubscription` nunca chamado. No teste de integração novo, `expect(res.statusCode).toBe(201)` recebe 404.

- [ ] **Passo 3: Implementar o mínimo**

Em `billing-service/src/modules/internal-admin/internal-admin-users.service.ts`, troque as linhas 72-75:

```ts
  async applyCouponByAdmin(userId: string, couponCode: string) {
    const normalizedCode = couponCode.trim().toUpperCase();

    return prisma.$transaction(async (tx) => {
```

por:

```ts
  async applyCouponByAdmin(userId: string, couponCode: string) {
    const normalizedCode = couponCode.trim().toUpperCase();

    // Usuário recém-cadastrado ainda não tem a linha no billing (bug 2).
    await billingService.ensureSubscription(userId);

    return prisma.$transaction(async (tx) => {
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm test -- src/modules/internal-admin/internal-admin.service.test.ts
npm run test:integration -- src/test/integration/internal-and-family.test.ts
```

Esperado: PASS.

- [ ] **Passo 5: Commit**

```powershell
git add src/modules/internal-admin/internal-admin-users.service.ts src/modules/internal-admin/internal-admin.service.test.ts src/test/integration/internal-and-family.test.ts
git commit -m @'
fix(billing): cupom do admin cria a assinatura FREE sob demanda (bug 2)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.3: Bug 10 — template de trial do notification-service com `planName`

**Files:**
- Modify: `notification-service/src/templates/trial-started.template.ts` (arquivo inteiro, 19 linhas)
- Modify: `notification-service/src/templates/short-text/trial-started.short.template.ts` (arquivo inteiro, 7 linhas)
- Test: `notification-service/src/templates/trial-started.template.test.ts`
- Test: `notification-service/src/templates/short-text/trial-started.short.template.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `TrialStartedTemplateData = { trialEndsAt: string; planName?: string }`
  - `export const DEFAULT_TRIAL_PLAN_NAME = 'Pro'`
  - O billing (Tarefa 1.5) passa a mandar `templateData.planName`

- [ ] **Passo 1: Escrever os testes que falham**

Substitua `notification-service/src/templates/trial-started.template.test.ts` por:

```ts
import { trialStartedTemplate } from './trial-started.template';

describe('trialStartedTemplate', () => {
  it('renders subject, html and text with trial end date and defaults the plan to Pro', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T00:00:00.000Z' });

    expect(result.subject).toBe('Seu trial Pro de 7 dias comecou');
    expect(result.html).toContain('2026-09-17T00:00:00.000Z');
    expect(result.text).toContain('2026-09-17T00:00:00.000Z');
    expect(result.text).toContain('plano Pro');
  });

  it('uses the plan name sent by the billing-service', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T00:00:00.000Z', planName: 'Família' });

    expect(result.subject).toBe('Seu trial Família de 7 dias comecou');
    expect(result.html).toContain('plano Família');
    expect(result.text).toContain('plano Família');
  });
});
```

Substitua `notification-service/src/templates/short-text/trial-started.short.template.test.ts` por:

```ts
import { trialStartedShortTemplate } from './trial-started.short.template';

describe('trialStartedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = trialStartedShortTemplate({ trialEndsAt: '2026-09-18' });

    expect(result.body).toContain('2026-09-18');
    expect(result.body).not.toContain('<');
  });

  it('uses the plan name sent by the billing-service and defaults to Pro', () => {
    expect(trialStartedShortTemplate({ trialEndsAt: '2026-09-18', planName: 'Família' }).body)
      .toContain('seu trial Família comecou');
    expect(trialStartedShortTemplate({ trialEndsAt: '2026-09-18' }).body)
      .toContain('seu trial Pro comecou');
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd notification-service
npm test -- src/templates/trial-started.template.test.ts src/templates/short-text/trial-started.short.template.test.ts
```

Esperado: FAIL de compilação no ts-jest: `TS2353: Object literal may only specify known properties, and 'planName' does not exist in type 'TrialStartedTemplateData'`.

- [ ] **Passo 3: Implementar o mínimo**

Substitua `notification-service/src/templates/trial-started.template.ts` por:

```ts
import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type TrialStartedTemplateData = {
  trialEndsAt: string;
  /** Nome do plano do trial (Pro ou Família). Pedidos antigos não mandam: vale 'Pro'. */
  planName?: string;
};

export const DEFAULT_TRIAL_PLAN_NAME = 'Pro';

export const trialStartedTemplate: EmailTemplate<TrialStartedTemplateData> = (data) => {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  const subject = `Seu trial ${planName} de 7 dias comecou`;

  const html = renderLayout(
    subject,
    `<p>Seu periodo de testes do plano ${planName} comecou e vai ate <strong>${data.trialEndsAt}</strong>.</p>
     <p>Aproveite todos os recursos premium durante o trial.</p>`,
  );

  const text = `Seu periodo de testes do plano ${planName} comecou e vai ate ${data.trialEndsAt}.\nAproveite todos os recursos premium durante o trial.`;

  return { subject, html, text };
};
```

Substitua `notification-service/src/templates/short-text/trial-started.short.template.ts` por:

```ts
import { DEFAULT_TRIAL_PLAN_NAME, type TrialStartedTemplateData } from '../trial-started.template';

export function trialStartedShortTemplate(data: TrialStartedTemplateData): { body: string } {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  return {
    body: `FinWise: seu trial ${planName} comecou e vai ate ${data.trialEndsAt}. Aproveite os recursos premium!`,
  };
}
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm test -- src/templates
npm run typecheck
```

Esperado: PASS em todos os testes de templates, incluindo os dois `registry.test.ts`, e o typecheck sem erros.

- [ ] **Passo 5: Commit**

```powershell
git add src/templates/trial-started.template.ts src/templates/trial-started.template.test.ts src/templates/short-text/trial-started.short.template.ts src/templates/short-text/trial-started.short.template.test.ts
git commit -m @'
fix(notification): template de trial usa o nome do plano, com Pro como padrao (bug 10)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.4: Bug 10 — `ensureFamilyGroup` substitui os três blocos duplicados

**Files:**
- Modify: `billing-service/src/modules/billing/billing.service.ts`: import de `@prisma/client` (`:1-5`), constante nova depois de `CACHE_TTL_SECONDS` (`:34`), método novo, `updateCurrentPlan` (`:245-251`), `inviteFamilyMember` (`:303-309`)
- Modify: `billing-service/src/modules/payments/payment.service.ts:330-336`
- Test: `billing-service/src/modules/billing/billing.service.test.ts` (troca os mocks `prisma.familyGroup.findUnique` dos testes de convite, nas linhas 206-210, 764-768 e 806-810)
- Test: `billing-service/src/modules/payments/payment.service.test.ts` (`:20`, `:30-36`, `:342`, `:355`, `:429`)

**Interfaces:**
- Consumes: nada.
- Produces: `BillingService.ensureFamilyGroup(ownerId: string): Promise<FamilyGroup>` (`FamilyGroup` de `@prisma/client`), usado pela Tarefa 1.5 e por `payment.service.ts`.

- [ ] **Passo 1: Escrever os testes que falham**

Em `billing-service/src/modules/billing/billing.service.test.ts`:

(a) Troque as **três** ocorrências idênticas (linhas 206-210, 764-768 e 806-810; use substituição de todas as ocorrências) de:

```ts
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
```

por:

```ts
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
```

(b) No teste `'creates or reuses a removed family membership when inviting by email'`, depois do `expect(prisma.familyMember.update)...` final (linha 246), acrescente:

```ts
    expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      create: { ownerId: 'owner-1', maxMembers: 4 },
      update: { maxMembers: 4 },
    });
```

(c) Antes do `});` final do `describe('BillingService', ...)`, acrescente:

```ts
  it('ensures the owner family group with the fixed member limit', async () => {
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({ id: 'group-1', ownerId: 'owner-1', maxMembers: 4 });

    await expect(service.ensureFamilyGroup('owner-1')).resolves.toEqual({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
    expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      create: { ownerId: 'owner-1', maxMembers: 4 },
      update: { maxMembers: 4 },
    });
  });
```

Em `billing-service/src/modules/payments/payment.service.test.ts`:

(a) Apague a linha 20 (`    familyGroup: { upsert: jest.fn() },`).

(b) Troque o mock das linhas 30-36:

```ts
jest.mock('../billing/billing.service', () => ({
  billingService: {
    invalidateCache: jest.fn(),
    getSubscriptionInfo: jest.fn(),
    notifyOwnerAndFamily: jest.fn(),
  },
}));
```

por:

```ts
jest.mock('../billing/billing.service', () => ({
  billingService: {
    invalidateCache: jest.fn(),
    getSubscriptionInfo: jest.fn(),
    notifyOwnerAndFamily: jest.fn(),
    ensureFamilyGroup: jest.fn(),
  },
}));
```

(c) Apague a linha 342 (`        (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({});`).

(d) Troque a linha 355 (`        expect(prisma.familyGroup.upsert).toHaveBeenCalled();`) por:

```ts
        expect(billingService.ensureFamilyGroup).toHaveBeenCalledWith('user-1');
```

(e) Troque a linha 429 (`        expect(prisma.familyGroup.upsert).not.toHaveBeenCalled();`) por:

```ts
        expect(billingService.ensureFamilyGroup).not.toHaveBeenCalled();
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/billing/billing.service.test.ts src/modules/payments/payment.service.test.ts
```

Esperado: FAIL. `billing.service.test.ts` não compila (`TS2339: Property 'ensureFamilyGroup' does not exist on type 'BillingService'`). Em `payment.service.test.ts`, o teste `'activates the plan, links the family group and redeems the coupon'` falha porque `prisma.familyGroup` é `undefined` no mock (`Cannot read properties of undefined (reading 'upsert')`).

- [ ] **Passo 3: Implementar o mínimo**

Em `billing-service/src/modules/billing/billing.service.ts`:

(a) Troque o import das linhas 1-5 por:

```ts
import {
  FamilyMemberStatus,
  PlanType,
  SubscriptionStatus,
  type FamilyGroup,
} from '@prisma/client';
```

(b) Depois de `const CACHE_TTL_SECONDS = 300;` (linha 34), acrescente:

```ts
const FAMILY_MAX_MEMBERS = 4;
```

(c) Logo depois do método `ensureSubscription` (Tarefa 1.1), acrescente:

```ts
  /**
   * Grupo familiar do dono, criado na primeira vez que o plano FAMILY precisa dele (troca
   * de plano, checkout pago, trial ou convite). Regra única para os três caminhos.
   */
  async ensureFamilyGroup(ownerId: string): Promise<FamilyGroup> {
    return prisma.familyGroup.upsert({
      where: { ownerId },
      create: { ownerId, maxMembers: FAMILY_MAX_MEMBERS },
      update: { maxMembers: FAMILY_MAX_MEMBERS },
    });
  }
```

(d) Em `updateCurrentPlan`, troque as linhas 245-251:

```ts
    if (plan.type === PlanType.FAMILY) {
      await prisma.familyGroup.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    }
```

por:

```ts
    if (plan.type === PlanType.FAMILY) {
      await this.ensureFamilyGroup(userId);
    }
```

(e) Em `inviteFamilyMember`, troque as linhas 303-309:

```ts
    let familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });

    if (!familyGroup) {
      familyGroup = await prisma.familyGroup.create({
        data: { ownerId, maxMembers: 4 },
      });
    }
```

por:

```ts
    const familyGroup = await this.ensureFamilyGroup(ownerId);
```

Em `billing-service/src/modules/payments/payment.service.ts`, troque as linhas 330-336:

```ts
    if (checkoutSession.plan.type === PlanType.FAMILY) {
      await prisma.familyGroup.upsert({
        where: { ownerId: event.userId },
        create: { ownerId: event.userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    }
```

por:

```ts
    if (checkoutSession.plan.type === PlanType.FAMILY) {
      await billingService.ensureFamilyGroup(event.userId);
    }
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm test -- src/modules/billing src/modules/payments
npm run typecheck
```

Esperado: PASS e typecheck sem erros.

- [ ] **Passo 5: Commit**

```powershell
git add src/modules/billing/billing.service.ts src/modules/billing/billing.service.test.ts src/modules/payments/payment.service.ts src/modules/payments/payment.service.test.ts
git commit -m @'
fix(billing): ensureFamilyGroup unico para troca de plano, checkout e convite (bug 10)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.5: Bug 10 — trial do plano pedido (`PRO` padrão, `FAMILY` cria o grupo)

**Files:**
- Modify: `billing-service/src/modules/billing/billing.service.ts`: tipos e constante depois de `SubscriptionInfo` (`:20-32`), `activateTrial` inteiro (`:150-192`)
- Modify: `billing-service/src/modules/billing/billing.schema.ts`, com schema novo depois de `trialActivatedSchema` (`:45-49`)
- Modify: `billing-service/src/modules/billing/billing.routes.ts:5-18` (import) e `:46-59` (rota do trial)
- Modify: `billing-service/src/modules/billing/billing.controller.ts:1-12` (imports) e `:26-41` (`activateTrial`)
- Test: `billing-service/src/modules/billing/billing.service.test.ts`
- Test: `billing-service/src/test/integration/subscriptions.test.ts` (`describe('Jornada usuário: trial')`)

**Interfaces:**
- Consumes:
  - `BillingService.ensureSubscription(userId: string): Promise<void>` (Tarefa 1.1)
  - `BillingService.ensureFamilyGroup(ownerId: string): Promise<FamilyGroup>` (Tarefa 1.4)
  - `templateData.planName` do template `trial-started` (Tarefa 1.3)
- Produces:
  - `export type TrialPlanType = Extract<PlanType, 'PRO' | 'FAMILY'>`
  - `export type ActivateTrialResult = { success: true; trialEndsAt: Date; planName: string } | { success: false; reason: string }`
  - `BillingService.activateTrial(userId: string, planType?: TrialPlanType): Promise<ActivateTrialResult>` (padrão `PlanType.PRO`)
  - `export const activateTrialBodySchema` em `billing.schema.ts`

- [ ] **Passo 1: Escrever os testes unitários que falham**

Em `billing-service/src/modules/billing/billing.service.test.ts`, antes do `});` final do `describe('BillingService', ...)`, acrescente:

```ts
  describe('activateTrial por plano (bug 10)', () => {
    function mockPlans(requested: { id: string; type: PlanType; name?: string; isActive: boolean } | null) {
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.type === PlanType.FREE ? { id: 'plan-free' } : requested
      ));
    }

    beforeEach(() => {
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
      });
    });

    it('activates a FAMILY trial, ensures the family group and e-mails the plan label', async () => {
      const ensureGroup = jest.spyOn(service, 'ensureFamilyGroup').mockResolvedValue({} as never);
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: true });

      const result = await service.activateTrial('owner-1', PlanType.FAMILY);

      expect(result).toMatchObject({ success: true, planName: 'Família' });
      expect(prisma.plan.findUnique).toHaveBeenCalledWith({ where: { type: PlanType.FAMILY } });
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({
        where: { userId: 'owner-1' },
        data: expect.objectContaining({ planId: 'plan-family', status: SubscriptionStatus.TRIAL, hadTrial: true }),
      });
      expect(ensureGroup).toHaveBeenCalledWith('owner-1');
      expect(notifyUser).toHaveBeenCalledWith('owner-1', expect.objectContaining({
        templateKey: 'trial-started',
        templateData: expect.objectContaining({ planName: 'Família' }),
        subject: 'Seu trial Família de 7 dias começou',
        idempotencyKey: 'trial-started:owner-1',
      }));
    });

    it('defaults to PRO, keeps the plan name for the API and uses the fixed label in the e-mail', async () => {
      const ensureGroup = jest.spyOn(service, 'ensureFamilyGroup').mockResolvedValue({} as never);
      mockPlans({ id: 'plan-pro', type: PlanType.PRO, name: 'Pro ✦', isActive: true });

      const result = await service.activateTrial('owner-1');

      expect(result).toMatchObject({ success: true, planName: 'Pro ✦' });
      expect(prisma.plan.findUnique).toHaveBeenCalledWith({ where: { type: PlanType.PRO } });
      expect(ensureGroup).not.toHaveBeenCalled();
      expect(notifyUser).toHaveBeenCalledWith('owner-1', expect.objectContaining({
        templateData: expect.objectContaining({ planName: 'Pro' }),
        subject: 'Seu trial Pro de 7 dias começou',
      }));
    });

    it('blocks a FAMILY trial after any previous trial (single hadTrial)', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        userId: 'owner-1',
        hadTrial: true,
        status: SubscriptionStatus.ACTIVE,
      });
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: true });

      await expect(service.activateTrial('owner-1', PlanType.FAMILY)).resolves.toEqual({
        success: false,
        reason: 'O período de trial já foi utilizado.',
      });
      expect(prisma.userSubscription.update).not.toHaveBeenCalled();
    });

    it('rejects a FAMILY trial when the Família plan is inactive', async () => {
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: false });

      await expect(service.activateTrial('owner-1', PlanType.FAMILY)).resolves.toEqual({
        success: false,
        reason: 'Plano Família não disponível.',
      });
    });
  });
```

- [ ] **Passo 2: Escrever os testes de integração que falham**

Em `billing-service/src/test/integration/subscriptions.test.ts`:

(a) No teste `'ativa trial de 7 dias uma vez e bloqueia a segunda (409)'`, troque:

```ts
    expect(first.json()).toMatchObject({ daysLeft: expect.any(Number) });
```

por:

```ts
    expect(first.json()).toMatchObject({
      daysLeft: expect.any(Number),
      message: 'Trial de 7 dias do plano Pro ativado com sucesso!',
    });
```

(b) No fim do `describe('Jornada usuário: trial', ...)`, acrescente:

```ts
  it('ativa o trial do plano Família: TRIAL, efetivo FAMILY, grupo criado e e-mail com o nome do plano', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);
    await stubAuthUserById(process.env.AUTH_SERVICE_URL!, {
      id: user.userId,
      email: user.email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
      payload: { planType: 'FAMILY' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().message).toBe('Trial de 7 dias do plano Família ativado com sucesso!');

    const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
    expect(me.json()).toMatchObject({
      planType: 'FAMILY',
      effectivePlanType: 'FAMILY',
      status: 'TRIAL',
      hadTrial: true,
      isFamilyOwner: true,
    });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.family);
    expect(await prisma.familyGroup.findUnique({ where: { ownerId: user.userId } })).not.toBeNull();

    const notificationCalls = await findWiremockRequests(process.env.NOTIFICATION_SERVICE_URL!, '/internal/notifications');
    const trialCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.recipient === user.email && c.request.bodyAsJson?.templateKey === 'trial-started',
    );
    expect(trialCall?.request.bodyAsJson).toMatchObject({
      subject: 'Seu trial Família de 7 dias começou',
      templateData: expect.objectContaining({ planName: 'Família' }),
    });
  });

  it('body vazio ({}) continua ativando o trial do Pro', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
      payload: {},
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().message).toBe('Trial de 7 dias do plano Pro ativado com sucesso!');
    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.pro);
  });

  it('planType inválido no trial responde 400 sem criar assinatura', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    for (const planType of ['FREE', 'GOLD']) {
      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/trial',
        headers: authHeader(user.token),
        payload: { planType },
      });
      expect(res.statusCode).toBe(400);
    }

    expect(await prisma.userSubscription.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('quem já teve o trial Pro não ganha o trial Família (409)', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);

    const pro = await app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) });
    expect(pro.statusCode).toBe(201);

    const family = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
      payload: { planType: 'FAMILY' },
    });
    expect(family.statusCode).toBe(409);
    expect(family.json()).toEqual({ message: 'O período de trial já foi utilizado.' });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.pro);
  });
```

- [ ] **Passo 3: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/billing/billing.service.test.ts
```

Esperado: FAIL de compilação: `TS2554: Expected 1 arguments, but got 2` nas chamadas `activateTrial('owner-1', PlanType.FAMILY)`.

```powershell
npm run test:integration -- src/test/integration/subscriptions.test.ts
```

Esperado: FAIL.
- A mensagem vem `Trial de 7 dias do plano Pro ativado com sucesso!` no teste Família, e `me.json().planType` vem `'PRO'`.
- O teste de `planType` inválido recebe 201 em vez de 400, porque a rota ainda não valida body.
- O teste "quem já teve o trial Pro" recebe 409, mas o teste Família falha antes.

- [ ] **Passo 4: Implementar o service**

Em `billing-service/src/modules/billing/billing.service.ts`, logo depois da interface `SubscriptionInfo` (fecha na linha 32), acrescente:

```ts
export type TrialPlanType = Extract<PlanType, 'PRO' | 'FAMILY'>;

export type ActivateTrialResult =
  | { success: true; trialEndsAt: Date; planName: string }
  | { success: false; reason: string };

/**
 * Rótulo fixo do plano no e-mail e nas mensagens de erro do trial. O `name` do plano é
 * editável no admin e pode ter decoração (o seed usa "Pro ✦"), o que quebraria o assunto
 * do e-mail.
 */
const TRIAL_PLAN_LABEL: Record<TrialPlanType, string> = {
  [PlanType.PRO]: 'Pro',
  [PlanType.FAMILY]: 'Família',
};
```

Substitua o método `activateTrial` inteiro (linhas 150-192, com a linha `await this.ensureSubscription(userId);` da Tarefa 1.1) por:

```ts
  async activateTrial(
    userId: string,
    planType: TrialPlanType = PlanType.PRO,
  ): Promise<ActivateTrialResult> {
    await this.ensureSubscription(userId);

    const subscription = await prisma.userSubscription.findUnique({ where: { userId } });

    if (!subscription) {
      return { success: false, reason: 'Assinatura não encontrada.' };
    }

    // Um único trial por usuário, de qualquer plano.
    if (subscription.hadTrial) {
      return { success: false, reason: 'O período de trial já foi utilizado.' };
    }

    const planLabel = TRIAL_PLAN_LABEL[planType];
    const plan = await prisma.plan.findUnique({ where: { type: planType } });

    if (!plan?.isActive) {
      return { success: false, reason: `Plano ${planLabel} não disponível.` };
    }

    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.userSubscription.update({
      where: { userId },
      data: {
        planId: plan.id,
        status: SubscriptionStatus.TRIAL,
        trialEndsAt,
        hadTrial: true,
      },
    });

    if (planType === PlanType.FAMILY) {
      await this.ensureFamilyGroup(userId);
    }

    await this.notifyOwnerAndFamily(userId);

    await notifyUser(userId, {
      templateKey: 'trial-started',
      templateData: { trialEndsAt: trialEndsAt.toISOString(), planName: planLabel },
      subject: `Seu trial ${planLabel} de 7 dias começou`,
      fallbackBody: `Seu trial do plano ${planLabel} comeca agora e termina em ${trialEndsAt.toISOString()}.`,
      idempotencyKey: `trial-started:${userId}`,
    });

    return { success: true, trialEndsAt, planName: plan.name };
  }
```

- [ ] **Passo 5: Rodar os unitários e ver passar**

```powershell
npm test -- src/modules/billing/billing.service.test.ts
```

Esperado: PASS, inclusive `'rejects trial activation when the subscription is missing or Pro is inactive'`, que continua esperando `Plano Pro não disponível.`.

- [ ] **Passo 6: Implementar schema, rota e controller**

Em `billing-service/src/modules/billing/billing.schema.ts`, logo depois de `trialActivatedSchema` (fecha na linha 49), acrescente:

```ts
export const activateTrialBodySchema = z.object({
  planType: z.enum(['PRO', 'FAMILY']).default('PRO').describe('Plano do trial (padrão: PRO)'),
}).optional();
```

Em `billing-service/src/modules/billing/billing.routes.ts`, no import de `./billing.schema` (linhas 5-18), acrescente `activateTrialBodySchema,` como primeiro item:

```ts
import {
  activateTrialBodySchema,
  acceptInviteParamsSchema,
  applyCouponSchema,
  couponAppliedResponseSchema,
  declineInviteParamsSchema,
  familyGroupResponseSchema,
  familyInvitesResponseSchema,
  inviteMemberBodySchema,
  plansListResponseSchema,
  removeMemberParamsSchema,
  subscriptionInfoSchema,
  trialActivatedSchema,
  updateCurrentPlanSchema,
} from './billing.schema';
```

e troque a rota das linhas 46-59 por:

```ts
    protectedTyped.post('/subscriptions/trial', {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Ativar trial de 7 dias',
        description: 'Ativa o período de avaliação do plano Pro (padrão) ou Família. Um único trial por usuário, de qualquer plano.',
        security: [{ bearerAuth: [] }],
        body: activateTrialBodySchema,
        response: {
          201: trialActivatedSchema,
          409: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.activateTrial);
```

Em `billing-service/src/modules/billing/billing.controller.ts`, troque os imports das linhas 1-12 por:

```ts
import { PlanType } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { billingService } from './billing.service';
import { familyService } from './family.service';
import {
  acceptInviteParamsSchema,
  activateTrialBodySchema,
  applyCouponSchema,
  declineInviteParamsSchema,
  inviteMemberBodySchema,
  removeMemberParamsSchema,
  updateCurrentPlanSchema,
} from './billing.schema';
```

e troque o método `activateTrial` (linhas 26-41) por:

```ts
  static async activateTrial(
    request: FastifyRequest<{ Body: z.infer<typeof activateTrialBodySchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const planType = activateTrialBodySchema.parse(request.body)?.planType ?? PlanType.PRO;
    const result = await billingService.activateTrial(userId, planType);

    if (!result.success) {
      return reply.status(409).send({ message: result.reason });
    }

    const daysLeft = Math.ceil((result.trialEndsAt.getTime() - Date.now()) / 86_400_000);

    return reply.status(201).send({
      message: `Trial de 7 dias do plano ${result.planName} ativado com sucesso!`,
      trialEndsAt: result.trialEndsAt.toISOString(),
      daysLeft,
    });
  }
```

- [ ] **Passo 7: Rodar e ver passar**

```powershell
npm run typecheck
npm run test:integration -- src/test/integration/subscriptions.test.ts
```

Esperado: typecheck sem erros e PASS em toda a suíte, incluindo os trials sem payload (body `undefined` passa pelo `.optional()`).

- [ ] **Passo 8: Commit**

```powershell
git add src/modules/billing/billing.service.ts src/modules/billing/billing.service.test.ts src/modules/billing/billing.schema.ts src/modules/billing/billing.routes.ts src/modules/billing/billing.controller.ts src/test/integration/subscriptions.test.ts
git commit -m @'
fix(billing): trial aceita planType PRO ou FAMILY, com PRO como padrao (bug 10)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.6: Bug 10 — membro não herda FAMILY de dono com trial vencido

**Files:**
- Modify: `billing-service/src/modules/billing/billing.service.ts`: helper novo depois de `getDaysLeftInTrial` (`:46-52`), `fetchFromDb` (`:524-528`), `applyFamilyAccess` (`:609-610`)
- Test: `billing-service/src/modules/billing/billing.service.test.ts`
- Test: `billing-service/src/test/integration/family-group.test.ts` (`setupFamilyOwnerAndInvitee` `:38-69` e teste novo)

**Interfaces:**
- Consumes: `activateTrial(userId, PlanType.FAMILY)` e `POST /subscriptions/trial { planType: 'FAMILY' }` (Tarefa 1.5).
- Produces: `function isExpiredTrial(subscription: { status: SubscriptionStatus; trialEndsAt: Date | null }): boolean`, função de módulo, não exportada.

- [ ] **Passo 1: Escrever os testes que falham**

Em `billing-service/src/modules/billing/billing.service.test.ts`, antes do `});` final do `describe('BillingService', ...)`, acrescente:

```ts
  describe('herança do plano Família com dono em trial', () => {
    function mockOwnerOnFamilyTrial(trialEndsAt: Date) {
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.userId === 'member-1'
          ? {
              userId: 'member-1',
              hadTrial: false,
              status: SubscriptionStatus.ACTIVE,
              trialEndsAt: null,
              plan: {
                type: PlanType.FREE,
                name: 'Gratuito',
                features: [{ feature: { key: 'transactions_per_month' }, limit: 50 }],
              },
            }
          : {
              userId: 'owner-1',
              hadTrial: true,
              status: SubscriptionStatus.TRIAL,
              trialEndsAt,
              plan: {
                type: PlanType.FAMILY,
                name: 'Família',
                features: [{ feature: { key: 'ai_categorization' }, limit: null }],
              },
            }
      ));
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: 'member-1',
        status: FamilyMemberStatus.ACTIVE,
        familyGroupId: 'group-1',
        familyGroup: { ownerId: 'owner-1' },
      });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    }

    it('does not pass FAMILY to members once the owner FAMILY trial has expired', async () => {
      mockOwnerOnFamilyTrial(new Date(Date.now() - 1_000));

      const info = await service.getSubscriptionInfo('member-1');

      expect(info).toMatchObject({
        effectivePlanType: PlanType.FREE,
        isFamilyMember: false,
        familyGroupId: null,
        features: [{ featureKey: 'transactions_per_month', limit: 50 }],
      });
    });

    it('keeps passing FAMILY to members while the owner FAMILY trial is running', async () => {
      mockOwnerOnFamilyTrial(new Date(Date.now() + 86_400_000));

      const info = await service.getSubscriptionInfo('member-1');

      expect(info).toMatchObject({
        effectivePlanType: PlanType.FAMILY,
        isFamilyMember: true,
        familyGroupId: 'group-1',
        features: [{ featureKey: 'ai_categorization', limit: null }],
      });
    });
  });
```

Em `billing-service/src/test/integration/family-group.test.ts`:

(a) Troque a função `setupFamilyOwnerAndInvitee` (linhas 38-69) por:

```ts
async function setupFamilyOwnerAndInvitee(options: { viaTrial?: boolean } = {}): Promise<FamilySetup> {
  await seedPlans(prisma);
  const owner = makeUser(app);
  const inviteeId = randomUUID();
  const invitee = makeUser(app, { userId: inviteeId, email: `invitee-${inviteeId.slice(0, 8)}@integration.test` });
  const now = new Date().toISOString();
  const inviteeSnapshot = {
    id: invitee.userId,
    email: invitee.email,
    deletedAt: null,
    purgeScheduledAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await stubAuthUserByEmail(WIREMOCK_URL, inviteeSnapshot);
  await stubAuthUserById(WIREMOCK_URL, inviteeSnapshot);
  await stubAuthUsersBatch(WIREMOCK_URL, [
    { id: owner.userId, email: owner.email, displayName: 'Dona' },
    { id: invitee.userId, email: invitee.email, displayName: 'Convidado' },
  ]);
  await stubNotificationServiceAccept(WIREMOCK_URL);

  if (options.viaTrial) {
    const trial = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(owner.token),
      payload: { planType: 'FAMILY' },
    });
    expect(trial.statusCode).toBe(201);
  } else {
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(owner.token),
      payload: { planType: 'FAMILY' },
    });
  }

  return { owner, invitee };
}
```

(b) No fim do `describe('Jornada usuário: ciclo completo do grupo familiar', ...)`, antes do `});` da linha 241, acrescente:

```ts
  it('membro deixa de herdar FAMILY quando o trial Família do dono vence', async () => {
    const setup = await setupFamilyOwnerAndInvitee({ viaTrial: true });
    const memberId = await invite(setup);
    const accept = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(setup.invitee.token),
    });
    expect(accept.statusCode).toBe(200);

    const during = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(setup.invitee.token) });
    expect(during.json()).toMatchObject({ effectivePlanType: 'FAMILY', isFamilyMember: true });

    await prisma.userSubscription.update({
      where: { userId: setup.owner.userId },
      data: { trialEndsAt: new Date(Date.now() - 60_000) },
    });
    const { redis } = await import('../../lib/redis');
    await redis.del(`subscription:${setup.invitee.userId}`);

    const after = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(setup.invitee.token) });
    expect(after.json()).toMatchObject({ effectivePlanType: 'FREE', isFamilyMember: false });
  });
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/billing/billing.service.test.ts
npm run test:integration -- src/test/integration/family-group.test.ts
```

Esperado: FAIL no unitário `'does not pass FAMILY to members once the owner FAMILY trial has expired'` (`effectivePlanType` vem `FAMILY`). No teste de integração novo, `after.json()` vem com `effectivePlanType: 'FAMILY'`. O unitário "keeps passing" já passa: ele fixa o comportamento que a correção não pode quebrar.

- [ ] **Passo 3: Implementar o mínimo**

Em `billing-service/src/modules/billing/billing.service.ts`:

(a) Logo depois da função `getDaysLeftInTrial` (fecha na linha 52), acrescente:

```ts
function isExpiredTrial(subscription: { status: SubscriptionStatus; trialEndsAt: Date | null }): boolean {
  return subscription.status === SubscriptionStatus.TRIAL
    && subscription.trialEndsAt !== null
    && subscription.trialEndsAt < new Date();
}
```

(b) Em `fetchFromDb`, troque as linhas 524-528:

```ts
    const expiredTrial = subscription.status === SubscriptionStatus.TRIAL
      && subscription.trialEndsAt
      && subscription.trialEndsAt < new Date();

    if (expiredTrial) {
```

por:

```ts
    if (isExpiredTrial(subscription)) {
```

(c) Em `applyFamilyAccess`, troque as linhas 609-610:

```ts
    const inheritedFamilyPlan = membership?.status === FamilyMemberStatus.ACTIVE
      && ownerSubscription?.plan.type === PlanType.FAMILY;
```

por:

```ts
    // Dono em trial Família vencido ainda tem o plano FAMILY no banco até alguém ler a
    // assinatura dele (o downgrade é preguiçoso); os membros não podem herdar nesse meio tempo.
    const inheritedFamilyPlan = membership?.status === FamilyMemberStatus.ACTIVE
      && ownerSubscription?.plan.type === PlanType.FAMILY
      && !isExpiredTrial(ownerSubscription);
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm test -- src/modules/billing
npm run typecheck
npm run test:integration -- src/test/integration/family-group.test.ts
```

Esperado: PASS e typecheck sem erros.

- [ ] **Passo 5: Commit**

```powershell
git add src/modules/billing/billing.service.ts src/modules/billing/billing.service.test.ts src/test/integration/family-group.test.ts
git commit -m @'
fix(billing): membro nao herda FAMILY de dono com trial vencido (bug 10)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.7: Bug 3 — respostas do billing aceitam todos os status

**Files:**
- Modify: `billing-service/src/modules/billing/billing.schema.ts:1` (import) e `:35`
- Modify: `billing-service/src/modules/internal/internal-subscriptions.routes.ts:1-6` (import) e `:22`
- Test: `billing-service/src/test/integration/payments.test.ts` (teste `'payment.failed marca a assinatura como PAST_DUE'`, `:403-434`)
- Test: `billing-service/src/test/integration/internal-and-family.test.ts` (`describe('Jornada interna: snapshot de features ...')`)

**Interfaces:**
- Consumes: nada.
- Produces: `GET /subscriptions/me` e `GET /internal/subscriptions/:userId/features` respondem `status` em `ACTIVE | TRIAL | PAST_DUE | CANCELED | INCOMPLETE`, o enum `SubscriptionStatus` do Prisma. A Tarefa 1.8 alinha os consumidores a esse contrato.

- [ ] **Passo 1: Escrever os testes que falham**

Em `billing-service/src/test/integration/payments.test.ts`, no teste `'payment.failed marca a assinatura como PAST_DUE'`, depois de `expect(subscription?.status).toBe('PAST_DUE');` (linha 433), acrescente:

```ts

      const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ planType: 'PRO', effectivePlanType: 'PRO', status: 'PAST_DUE' });
      // Carência: PAST_DUE mantém as features do plano.
      expect(me.json().features.length).toBeGreaterThan(0);
```

Em `billing-service/src/test/integration/internal-and-family.test.ts`, no fim do `describe('Jornada interna: snapshot de features (consumido por outros serviços)', ...)`, antes do `});` da linha 70, acrescente:

```ts
  it('retorna snapshot PAST_DUE mantendo as features do plano (carência)', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'PAST_DUE' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ userId, planType: 'PRO', effectivePlanType: 'PRO', status: 'PAST_DUE' });
    expect(res.json().features.length).toBeGreaterThan(0);
  });
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd billing-service
npm run test:integration -- src/test/integration/payments.test.ts src/test/integration/internal-and-family.test.ts
```

Esperado: FAIL nos dois testes, com `expect(...statusCode).toBe(200)` recebendo 500. A serialização Zod da resposta rejeita `status: 'PAST_DUE'`.

- [ ] **Passo 3: Implementar o mínimo**

Em `billing-service/src/modules/billing/billing.schema.ts`, troque a linha 1:

```ts
import { PlanType } from '@prisma/client';
```

por:

```ts
import { PlanType, SubscriptionStatus } from '@prisma/client';
```

e a linha 35:

```ts
  status: z.enum(['ACTIVE', 'TRIAL']),
```

por:

```ts
  // Todos os status do Prisma: PAST_DUE (carência), CANCELED e INCOMPLETE também chegam aqui.
  status: z.nativeEnum(SubscriptionStatus),
```

Em `billing-service/src/modules/internal/internal-subscriptions.routes.ts`, acrescente o import logo depois de `import type { FastifyInstance } from 'fastify';`:

```ts
import { SubscriptionStatus } from '@prisma/client';
```

e troque a linha 22:

```ts
          status: z.enum(['ACTIVE', 'TRIAL']),
```

por:

```ts
          status: z.nativeEnum(SubscriptionStatus),
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm run typecheck
npm run test:integration -- src/test/integration/payments.test.ts src/test/integration/internal-and-family.test.ts
```

Esperado: typecheck sem erros e PASS.

- [ ] **Passo 5: Commit**

```powershell
git add src/modules/billing/billing.schema.ts src/modules/internal/internal-subscriptions.routes.ts src/test/integration/payments.test.ts src/test/integration/internal-and-family.test.ts
git commit -m @'
fix(billing): respostas de assinatura aceitam PAST_DUE, CANCELED e INCOMPLETE (bug 3)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.8: Bug 3 — tipos dos consumidores (auth, core-finance, ai)

**Files:**
- Modify: `auth-service/src/modules/auth/plan.types.ts:4`
- Modify: `auth-service/src/test/integration/helpers/wiremock.ts:1-6`
- Modify: `core-finance-service/src/lib/billing-service.client.ts:11-18`
- Modify: `core-finance-service/src/test/integration/helpers/wiremock.ts:11-18`
- Modify: `ai-service/src/lib/billing-service.client.ts:11-18`
- Test: `auth-service/src/modules/auth/plan.types.test.ts`
- Test: `core-finance-service/src/lib/billing-service.client.test.ts`
- Test: `ai-service/src/lib/billing-service.client.test.ts`

**Interfaces:**
- Consumes: o contrato de status da Tarefa 1.7.
- Produces:
  - `auth-service`: `subscriptionStatuses = ['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELED', 'INCOMPLETE'] as const` e `SubscriptionStatus` derivado
  - `core-finance-service` e `ai-service`: `export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE'` em `src/lib/billing-service.client.ts`, com `SubscriptionSnapshot.status: SubscriptionStatus`

- [ ] **Passo 1: Escrever os testes que falham**

Substitua `auth-service/src/modules/auth/plan.types.test.ts` por:

```ts
import { getPlanName, subscriptionStatuses } from './plan.types';

describe('getPlanName', () => {
  it('mapeia cada tipo de plano para o nome em português', () => {
    expect(getPlanName('PRO')).toBe('Pro');
    expect(getPlanName('FAMILY')).toBe('Familia');
    expect(getPlanName('FREE')).toBe('Gratuito');
  });
});

describe('subscriptionStatuses', () => {
  it('espelha todos os status de assinatura do billing-service', () => {
    expect(subscriptionStatuses).toEqual(['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELED', 'INCOMPLETE']);
  });
});
```

Em `core-finance-service/src/lib/billing-service.client.test.ts`, troque a linha 20:

```ts
import { BillingFeatureGateClient } from './billing-service.client';
```

por:

```ts
import { BillingFeatureGateClient, type SubscriptionSnapshot } from './billing-service.client';
```

e, dentro do `describe('BillingFeatureGateClient', ...)`, logo antes do bloco `describe('invalidateCache', ...)`, acrescente:

```ts
  describe('status da assinatura', () => {
    it('mantém as features de uma assinatura em atraso (PAST_DUE é carência)', async () => {
      const pastDue: SubscriptionSnapshot = {
        userId: 'user-1',
        planType: 'PRO',
        effectivePlanType: 'PRO',
        status: 'PAST_DUE',
        features: [{ featureKey: 'ai_categorization', limit: null }],
        generatedAt: '2026-09-24T00:00:00.000Z',
      };
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => pastDue });

      await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
    });
  });

```

Em `ai-service/src/lib/billing-service.client.test.ts`, troque a linha 20:

```ts
import { BillingFeatureGateClient } from './billing-service.client';
```

por:

```ts
import { BillingFeatureGateClient, type SubscriptionSnapshot } from './billing-service.client';
```

e, dentro do `describe('BillingFeatureGateClient', ...)`, logo antes do teste `'throws when billing-service returns an error'`, acrescente:

```ts
  it('keeps feature access for a PAST_DUE subscription (grace period)', async () => {
    const pastDue: SubscriptionSnapshot = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'PAST_DUE',
      features: [{ featureKey: 'ai_categorization', limit: null }],
      generatedAt: '2026-09-24T00:00:00.000Z',
    };
    fetchMock.mockResolvedValue({ ok: true, json: async () => pastDue });

    await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
  });

```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd auth-service; npm test -- src/modules/auth/plan.types.test.ts; cd ..
cd core-finance-service; npm test -- src/lib/billing-service.client.test.ts; cd ..
cd ai-service; npm test -- src/lib/billing-service.client.test.ts; cd ..
```

Esperado:
- auth: FAIL com `expect(received).toEqual(expected)`. Recebido `["ACTIVE", "TRIAL"]`.
- core-finance: FAIL de compilação no ts-jest: `TS2322: Type '"PAST_DUE"' is not assignable to type '"ACTIVE" | "TRIAL"'`.
- ai: a mesma falha de compilação do core-finance.

- [ ] **Passo 3: Implementar o mínimo**

`auth-service/src/modules/auth/plan.types.ts`, linha 4. Troque:

```ts
export const subscriptionStatuses = ['ACTIVE', 'TRIAL'] as const;
```

por:

```ts
// Espelha o enum SubscriptionStatus do billing-service. PAST_DUE é carência: mantém o plano.
export const subscriptionStatuses = ['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELED', 'INCOMPLETE'] as const;
```

`auth-service/src/test/integration/helpers/wiremock.ts`, linhas 1-6. Troque:

```ts
export type BillingSnapshotStub = {
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: 'ACTIVE' | 'TRIAL';
  features: Array<{ featureKey: string; limit: number | null }>;
};
```

por:

```ts
import type { SubscriptionStatus } from '../../../modules/auth/plan.types';

export type BillingSnapshotStub = {
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: Array<{ featureKey: string; limit: number | null }>;
};
```

`core-finance-service/src/lib/billing-service.client.ts` e `ai-service/src/lib/billing-service.client.ts`, linhas 11-18 de cada um (texto idêntico nos dois). Troque:

```ts
export interface SubscriptionSnapshot {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: 'ACTIVE' | 'TRIAL';
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
}
```

por:

```ts
/** Espelha o enum SubscriptionStatus do billing-service. PAST_DUE é carência: mantém as features. */
export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE';

export interface SubscriptionSnapshot {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
}
```

`core-finance-service/src/test/integration/helpers/wiremock.ts`, linhas 11-18. Troque:

```ts
export type SubscriptionSnapshot = {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: 'ACTIVE' | 'TRIAL';
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
};
```

por:

```ts
export type SubscriptionSnapshot = {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
};
```

e acrescente, como primeira linha do arquivo (antes do comentário `/**` de abertura):

```ts
import type { SubscriptionStatus } from '../../../lib/billing-service.client';

```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
cd auth-service; npm test -- src/modules/auth/plan.types.test.ts; npm run typecheck; cd ..
cd core-finance-service; npm test -- src/lib/billing-service.client.test.ts; npm run typecheck; cd ..
cd ai-service; npm test -- src/lib/billing-service.client.test.ts; npm run typecheck; cd ..
```

Esperado: PASS nos três e typecheck sem erros.

- [ ] **Passo 5: Commit**

Da raiz do worktree:

```powershell
git add auth-service/src/modules/auth/plan.types.ts auth-service/src/modules/auth/plan.types.test.ts auth-service/src/test/integration/helpers/wiremock.ts core-finance-service/src/lib/billing-service.client.ts core-finance-service/src/lib/billing-service.client.test.ts core-finance-service/src/test/integration/helpers/wiremock.ts ai-service/src/lib/billing-service.client.ts ai-service/src/lib/billing-service.client.test.ts
git commit -m @'
fix(auth,core-finance,ai): tipos aceitam todos os status de assinatura do billing (bug 3)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.9: Bug 1 — provider do Stripe lê o formato atual das faturas

**Files:**
- Modify: `billing-service/src/lib/payments/stripe.provider.ts:24-35` (docstring e `extractUserId`) e `:110-166` (switch de eventos)
- Test: `billing-service/src/lib/payments/stripe.provider.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `verifyAndParseWebhook` devolve `invoice.paid`, `payment.failed` e `subscription.canceled` com `userId` **opcional**, desde que haja `providerSubscriptionId`. Só vira `unknown` quando faltam os dois. A Tarefa 1.10 resolve o usuário nesses casos.

- [ ] **Passo 1: Escrever os testes que falham**

Em `billing-service/src/lib/payments/stripe.provider.test.ts`, dentro do `describe('verifyAndParseWebhook', ...)`, antes do teste `'treats an unmapped event type as unknown but still signature-valid'` (linha 262), acrescente:

```ts
    it('normalizes invoice.paid in the current Stripe API shape (parent.subscription_details)', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_basil_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_basil_1',
            customer: 'cus_1',
            amount_paid: 2990,
            currency: 'brl',
            hosted_invoice_url: 'https://invoice.stripe.test/in_basil_1',
            period_start: 1_700_000_000,
            period_end: 1_702_592_000,
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_basil_1', metadata: { userId: 'user-1', planType: 'PRO' } },
            },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toMatchObject({
        providerEventId: 'evt_basil_1',
        type: 'invoice.paid',
        userId: 'user-1',
        providerCustomerId: 'cus_1',
        providerSubscriptionId: 'sub_basil_1',
        invoice: { providerInvoiceId: 'in_basil_1', amount: 29.9, currency: 'BRL' },
      });
    });

    it('reads the userId from the legacy top-level subscription_details of an invoice', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_legacy_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            subscription: 'sub_legacy_1',
            metadata: {},
            subscription_details: { metadata: { userId: 'user-1' } },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_legacy_1',
        type: 'payment.failed',
        userId: 'user-1',
        providerSubscriptionId: 'sub_legacy_1',
      });
    });

    it('keeps an invoice event without userId when the subscription id is present', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_orphan_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            metadata: {},
            parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_orphan_1', metadata: {} } },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_orphan_1',
        type: 'payment.failed',
        userId: undefined,
        providerSubscriptionId: 'sub_orphan_1',
      });
    });

    it('keeps customer.subscription.deleted without userId when the subscription id is present', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_orphan_2',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_orphan_2', metadata: {} } },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_orphan_2',
        type: 'subscription.canceled',
        userId: undefined,
        providerSubscriptionId: 'sub_orphan_2',
      });
    });

    it('treats invoice and subscription events with neither userId nor subscription id as unknown', async () => {
      for (const [id, type] of [['evt_none_1', 'invoice.payment_failed'], ['evt_none_2', 'customer.subscription.deleted']]) {
        const rawBody = JSON.stringify({ id, type, data: { object: { metadata: {} } } });
        const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

        await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
          providerEventId: id,
          type: 'unknown',
        });
      }
    });
```

- [ ] **Passo 2: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/lib/payments/stripe.provider.test.ts
```

Esperado: FAIL nos quatro primeiros testes novos. Eles recebem `{ providerEventId: ..., type: 'unknown' }`. O quinto já passa: ele fixa o limite da regra.

- [ ] **Passo 3: Implementar o mínimo**

Em `billing-service/src/lib/payments/stripe.provider.ts`, troque as linhas 24-35 (docstring e `extractUserId`) por:

```ts
type StripeObject = Record<string, unknown>;

type StripeSubscriptionDetails = {
  subscription?: unknown;
  metadata?: { userId?: unknown } | null;
} | null;

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** `parent.subscription_details` das faturas na API do Stripe a partir de 2025-03-31 (basil). */
function parentSubscriptionDetails(object: StripeObject): StripeSubscriptionDetails | undefined {
  return (object.parent as { subscription_details?: StripeSubscriptionDetails } | null | undefined)
    ?.subscription_details;
}

/**
 * Extrai o userId de um evento Stripe, na ordem:
 * - `client_reference_id`: setado no checkout (`checkout.session.completed`);
 * - `metadata.userId`: assinatura (`customer.subscription.*`), copiado do
 *   `subscription_data.metadata` enviado na criação do checkout;
 * - `parent.subscription_details.metadata.userId`: faturas na API 2025-03-31 (basil) em
 *   diante, que não trazem mais a metadata da assinatura no topo;
 * - `subscription_details.metadata.userId`: faturas nas versões da API entre 2022 e 2025.
 * Sem nenhum deles, o `payment.service` ainda resolve o usuário pelo `providerSubscriptionId`.
 */
function extractUserId(object: StripeObject): string | undefined {
  const metadata = object.metadata as { userId?: unknown } | null | undefined;
  const legacyDetails = object.subscription_details as StripeSubscriptionDetails | undefined;
  return stringOrUndefined(object.client_reference_id)
    ?? stringOrUndefined(metadata?.userId)
    ?? stringOrUndefined(parentSubscriptionDetails(object)?.metadata?.userId)
    ?? stringOrUndefined(legacyDetails?.metadata?.userId);
}

/** Id da assinatura de uma fatura: `subscription` (API antiga) ou `parent.subscription_details.subscription` (basil). */
function extractInvoiceSubscriptionId(object: StripeObject): string | undefined {
  return stringOrUndefined(object.subscription)
    ?? stringOrUndefined(parentSubscriptionDetails(object)?.subscription);
}
```

Troque o trecho das linhas 110-166, de `const object = event.data.object;` até o fim do `switch`, por:

```ts
    const object = event.data.object;
    const userId = extractUserId(object);
    const unknownEvent: PaymentWebhookEvent = { providerEventId: event.id, type: 'unknown' };

    switch (event.type) {
      case 'checkout.session.completed':
        return {
          providerEventId: event.id,
          type: 'checkout.completed',
          userId,
          providerSessionId: typeof object.id === 'string' ? object.id : undefined,
          providerCustomerId: typeof object.customer === 'string' ? object.customer : undefined,
          providerSubscriptionId: typeof object.subscription === 'string' ? object.subscription : undefined,
        };

      // Faturas e assinaturas: sem userId, o id da assinatura basta, e o payment.service
      // resolve o dono pelo banco. Só vira `unknown` quando faltam os dois.
      case 'invoice.paid': {
        const providerSubscriptionId = extractInvoiceSubscriptionId(object);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        const periodStart = new Date(Number(object.period_start) * 1000);
        const periodEnd = new Date(Number(object.period_end) * 1000);
        return {
          providerEventId: event.id,
          type: 'invoice.paid',
          userId,
          providerCustomerId: typeof object.customer === 'string' ? object.customer : undefined,
          providerSubscriptionId,
          periodEnd,
          invoice: {
            providerInvoiceId: String(object.id),
            amount: Number(object.amount_paid) / 100,
            currency: String(object.currency).toUpperCase(),
            hostedInvoiceUrl: typeof object.hosted_invoice_url === 'string' ? object.hosted_invoice_url : undefined,
            periodStart,
            periodEnd,
          },
        };
      }

      case 'invoice.payment_failed': {
        const providerSubscriptionId = extractInvoiceSubscriptionId(object);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        return {
          providerEventId: event.id,
          type: 'payment.failed',
          userId,
          providerSubscriptionId,
        };
      }

      case 'customer.subscription.deleted': {
        const providerSubscriptionId = stringOrUndefined(object.id);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        return {
          providerEventId: event.id,
          type: 'subscription.canceled',
          userId,
          providerSubscriptionId,
        };
      }

      default:
        return unknownEvent;
    }
```

- [ ] **Passo 4: Rodar e ver passar**

```powershell
npm test -- src/lib/payments/stripe.provider.test.ts
npm run typecheck
```

Esperado: PASS em todos os testes, novos e antigos, e typecheck sem erros.

- [ ] **Passo 5: Commit**

```powershell
git add src/lib/payments/stripe.provider.ts src/lib/payments/stripe.provider.test.ts
git commit -m @'
fix(billing): provider do Stripe le userId e assinatura de parent.subscription_details (bug 1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.10: Bug 1 — webhook resolve o usuário pela assinatura no banco

**Files:**
- Modify: `billing-service/src/modules/payments/payment.service.ts:221-230` (`handleWebhook`) e método privado novo
- Modify: `billing-service/src/lib/payments/payment-provider.interface.ts:47-48`
- Test: `billing-service/src/modules/payments/payment.service.test.ts` (`describe('handleWebhook')`)
- Test: `billing-service/src/test/integration/payments.test.ts` (`describe('webhook do gateway de pagamento')`)

**Interfaces:**
- Consumes: eventos sem `userId` e com `providerSubscriptionId` (Tarefa 1.9).
- Produces: `PaymentService.resolveEventUser(event: PaymentWebhookEvent): Promise<PaymentWebhookEvent>`, privado.

- [ ] **Passo 1: Escrever os testes unitários que falham**

Em `billing-service/src/modules/payments/payment.service.test.ts`, dentro do `describe('handleWebhook', ...)`, logo depois do teste `'marks an event without a resolvable userId as ignored'` (termina na linha 320), acrescente:

```ts
    it('resolves the user by providerSubscriptionId when the provider event has no userId', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({
        providerEventId: 'evt_20',
        type: 'payment.failed',
        providerSubscriptionId: 'sub_20',
      });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-20' });
      (prisma.userSubscription.findUnique as jest.Mock)
        .mockResolvedValueOnce({ userId: 'user-20' })
        .mockResolvedValueOnce({ id: 'sub-row-20' });
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

      expect(prisma.userSubscription.findUnique).toHaveBeenNthCalledWith(1, {
        where: { providerSubscriptionId: 'sub_20' },
        select: { userId: true },
      });
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({
        where: { userId: 'user-20' },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-20' },
        data: { status: 'PROCESSED', processedAt: expect.any(Date) },
      });
    });

    it('ignores the event when the providerSubscriptionId matches no local subscription', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({
        providerEventId: 'evt_21',
        type: 'invoice.paid',
        providerSubscriptionId: 'sub_unknown',
      });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-21' });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValueOnce(null);

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

      expect(prisma.invoice.create).not.toHaveBeenCalled();
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-21' },
        data: { status: 'IGNORED', processedAt: expect.any(Date) },
      });
    });
```

- [ ] **Passo 2: Escrever os testes de integração que falham**

Em `billing-service/src/test/integration/payments.test.ts`, no fim do `describe('webhook do gateway de pagamento', ...)`, antes do `});` da linha 461, acrescente:

```ts
    it('invoice.paid no formato atual do Stripe (metadata em parent.subscription_details) registra a fatura', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_basil_1' },
      });

      const periodStart = Math.floor(Date.now() / 1000);
      const periodEnd = periodStart + 30 * 24 * 60 * 60;
      const rawBody = JSON.stringify({
        id: 'evt_invoice_basil_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_test_basil_1',
            amount_paid: 1990,
            currency: 'brl',
            period_start: periodStart,
            period_end: periodEnd,
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_test_basil_1', metadata: { userId: user.userId, planType: 'PRO' } },
            },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const invoice = await prisma.invoice.findUnique({ where: { providerInvoiceId: 'in_test_basil_1' } });
      expect(invoice).toMatchObject({ userId: user.userId, status: 'PAID' });
      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_invoice_basil_1' } });
      expect(event?.status).toBe('PROCESSED');
    });

    it('invoice.payment_failed sem userId resolve o dono pela assinatura no banco e marca PAST_DUE', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_basil_2' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_failed_basil_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: 'in_test_basil_2',
            metadata: {},
            parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_test_basil_2', metadata: {} } },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.status).toBe('PAST_DUE');
      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_failed_basil_1' } });
      expect(event?.status).toBe('PROCESSED');
    });
```

- [ ] **Passo 3: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/payments/payment.service.test.ts
```

Esperado: FAIL em `'resolves the user by providerSubscriptionId...'`. O `paymentEvent.update` vem com `status: 'IGNORED'` e `userSubscription.findUnique` nunca é chamado. O teste `'ignores the event when...'` já passa.

```powershell
npm run test:integration -- src/test/integration/payments.test.ts
```

Esperado: o teste `invoice.paid` no formato atual já passa, porque a Tarefa 1.9 lê a metadata do `parent`. O teste `invoice.payment_failed sem userId` FALHA: `subscription?.status` vem `'ACTIVE'` e o evento fica `IGNORED`.

- [ ] **Passo 4: Implementar o mínimo**

Em `billing-service/src/modules/payments/payment.service.ts`, troque as linhas 221-230:

```ts
    if (event.type === 'unknown' || !event.userId) {
      await prisma.paymentEvent.update({
        where: { id: paymentEventId },
        data: { status: 'IGNORED', processedAt: new Date() },
      });
      return { statusCode: 200 };
    }

    try {
      await this.applyEvent(event, provider.name);
```

por:

```ts
    const resolvedEvent = await this.resolveEventUser(event);

    if (resolvedEvent.type === 'unknown' || !resolvedEvent.userId) {
      await prisma.paymentEvent.update({
        where: { id: paymentEventId },
        data: { status: 'IGNORED', processedAt: new Date() },
      });
      return { statusCode: 200 };
    }

    try {
      await this.applyEvent(resolvedEvent, provider.name);
```

e acrescente o método logo antes do bloco de comentários `//` da linha 250, que precede `private async applyEvent(`:

```ts
  /**
   * Faturas do Stripe nas versões recentes da API podem chegar sem o userId que o provider
   * sabe ler. Com o id da assinatura, o dono sai do banco (`providerSubscriptionId` é
   * único), e o evento continua valendo mesmo que o formato do gateway mude de novo.
   */
  private async resolveEventUser(event: PaymentWebhookEvent): Promise<PaymentWebhookEvent> {
    if (event.type === 'unknown' || event.userId || !event.providerSubscriptionId) {
      return event;
    }

    const subscription = await prisma.userSubscription.findUnique({
      where: { providerSubscriptionId: event.providerSubscriptionId },
      select: { userId: true },
    });

    return subscription ? { ...event, userId: subscription.userId } : event;
  }

```

Em `billing-service/src/lib/payments/payment-provider.interface.ts`, troque as linhas 47-48:

```ts
  /** Ausente apenas quando `type === 'unknown'` — evento que não pertence ao nosso fluxo. */
  userId?: string;
```

por:

```ts
  /**
   * Dono do evento. Ausente em `type === 'unknown'` e, nos eventos de fatura e assinatura,
   * quando o provider não consegue lê-lo do payload. Nesse caso o `payment.service` resolve
   * o usuário pelo `providerSubscriptionId`.
   */
  userId?: string;
```

- [ ] **Passo 5: Rodar e ver passar**

```powershell
npm test -- src/modules/payments src/lib/payments
npm run typecheck
npm run test:integration -- src/test/integration/payments.test.ts
```

Esperado: PASS e typecheck sem erros.

- [ ] **Passo 6: Commit**

```powershell
git add src/modules/payments/payment.service.ts src/modules/payments/payment.service.test.ts src/lib/payments/payment-provider.interface.ts src/test/integration/payments.test.ts
git commit -m @'
fix(billing): webhook resolve o usuario pelo providerSubscriptionId quando falta userId (bug 1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.11: Bug 4 — voltar para FREE cancela no gateway

**Files:**
- Modify: `billing-service/src/modules/billing/billing.service.ts`: imports (`:1-13`), `logger` e tipo de retorno novos, `updateCurrentPlan` inteiro (`:194-271`, com o `ensureFamilyGroup` da Tarefa 1.4)
- Modify: `billing-service/src/modules/billing/billing.routes.ts:61-76`
- Modify: `billing-service/src/modules/billing/billing.controller.ts:43-63`
- Test: `billing-service/src/modules/billing/billing.service.test.ts` (mock novo no topo e `describe` novo)
- Test: `billing-service/src/test/integration/payments.test.ts` (`describe` novo em `'Jornada: billing real ligado'`)

**Interfaces:**
- Consumes:
  - `getPaymentProvider(): PaymentProvider` de `src/lib/payments/provider-factory.ts`
  - `PaymentProvider.cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void>`
- Produces:
  - `export type UpdateCurrentPlanResult = { userResponse: SubscriptionInfo } | { planNotFound: true } | { checkoutRequired: true } | { providerCancelFailed: true }`
  - `PUT /subscriptions/me/plan` responde 502 `{ message }` quando o gateway falha

- [ ] **Passo 1: Escrever os testes unitários que falham**

Em `billing-service/src/modules/billing/billing.service.test.ts`:

(a) Logo depois do `jest.mock('../../lib/notify-user', ...)` (termina na linha 58), acrescente:

```ts
jest.mock('../../lib/payments/provider-factory', () => ({
  getPaymentProvider: jest.fn(),
}));
```

(b) Logo depois de `import { notifyUser } from '../../lib/notify-user';` (linha 62), acrescente:

```ts
import { getPaymentProvider } from '../../lib/payments/provider-factory';
```

(c) Antes do `});` final do `describe('BillingService', ...)`, acrescente:

```ts
  describe('updateCurrentPlan para FREE com assinatura no gateway (bug 4)', () => {
    const fakeProvider = {
      name: 'stripe' as const,
      createCheckoutSession: jest.fn(),
      verifyAndParseWebhook: jest.fn(),
      cancelSubscription: jest.fn(),
    };

    beforeEach(() => {
      (getPaymentProvider as jest.Mock).mockReturnValue(fakeProvider);
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({ planType: PlanType.FREE } as never);
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => ({
        id: where.type === PlanType.FREE ? 'plan-free' : 'plan-pro',
        type: where.type,
        isActive: true,
        name: where.type === PlanType.FREE ? 'Gratuito' : 'Pro',
      }));
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
    });

    function mockLinkedSubscription(providerSubscriptionId: string | null) {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        hadTrial: true,
        status: SubscriptionStatus.ACTIVE,
        providerSubscriptionId,
        plan: { type: PlanType.PRO, name: 'Pro' },
      });
    }

    it('cancels the gateway subscription immediately and unlinks it in the same upsert', async () => {
      mockLinkedSubscription('sub_1');
      fakeProvider.cancelSubscription.mockResolvedValue(undefined);

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        userResponse: { planType: PlanType.FREE },
      });

      expect(fakeProvider.cancelSubscription).toHaveBeenCalledWith('sub_1', false);
      expect(prisma.userSubscription.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: {
          hadTrial: true,
          status: true,
          providerSubscriptionId: true,
          plan: { select: { type: true, name: true } },
        },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: {
          planId: 'plan-free',
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: true,
          provider: null,
          providerCustomerId: null,
          providerSubscriptionId: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        },
      }));
      expect(fakeProvider.cancelSubscription.mock.invocationCallOrder[0])
        .toBeLessThan((prisma.userSubscription.upsert as jest.Mock).mock.invocationCallOrder[0]);
    });

    it('keeps the paid plan and reports providerCancelFailed when the gateway fails', async () => {
      mockLinkedSubscription('sub_1');
      fakeProvider.cancelSubscription.mockRejectedValue(new Error('Stripe subscription cancellation failed with status 500'));

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        providerCancelFailed: true,
      });

      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
      expect(service.notifyOwnerAndFamily).not.toHaveBeenCalled();
      expect(notifyUser).not.toHaveBeenCalled();
    });

    it('downgrades without calling the gateway when the subscription is not linked to one', async () => {
      mockLinkedSubscription(null);

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        userResponse: { planType: PlanType.FREE },
      });

      expect(getPaymentProvider).not.toHaveBeenCalled();
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: { planId: 'plan-free', status: SubscriptionStatus.ACTIVE, trialEndsAt: null, hadTrial: true },
      }));
    });

    it('does not touch the gateway when the target plan is not FREE', async () => {
      mockLinkedSubscription('sub_1');

      await service.updateCurrentPlan('user-1', PlanType.PRO);

      expect(getPaymentProvider).not.toHaveBeenCalled();
      expect(fakeProvider.cancelSubscription).not.toHaveBeenCalled();
    });
  });
```

- [ ] **Passo 2: Escrever os testes de integração que falham**

Em `billing-service/src/test/integration/payments.test.ts`, dentro do `describe('Jornada: billing real ligado', ...)`, logo antes do `describe('configuração pública de billing', ...)` (linha 500), acrescente:

```ts
  describe('downgrade para FREE pela rota legada (bug 4)', () => {
    async function stubStripeImmediateCancel(subscriptionId: string, status: number): Promise<void> {
      const response = await fetch(`${WIREMOCK_URL}/__admin/mappings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: { method: 'DELETE', urlPath: `/v1/subscriptions/${subscriptionId}` },
          response: {
            status,
            headers: { 'Content-Type': 'application/json' },
            jsonBody: status < 400 ? { id: subscriptionId, status: 'canceled' } : { error: { message: 'gateway fora do ar' } },
          },
        }),
      });
      if (!response.ok) {
        throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
      }
    }

    async function createLinkedProSubscription(userId: string, proPlanId: string, subscriptionId: string) {
      await prisma.userSubscription.create({
        data: {
          userId,
          planId: proPlanId,
          status: 'ACTIVE',
          provider: 'stripe',
          providerCustomerId: `cus_${subscriptionId}`,
          providerSubscriptionId: subscriptionId,
          currentPeriodEnd: new Date(Date.now() + 86_400_000),
        },
      });
    }

    it('cancela a assinatura no gateway na hora e desvincula a assinatura local', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_7');
      await stubStripeImmediateCancel('sub_test_7', 200);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ planType: 'FREE' });
      expect(await findWiremockRequests(WIREMOCK_URL, '/v1/subscriptions/sub_test_7')).toHaveLength(1);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({
        planId: plans.free,
        provider: null,
        providerCustomerId: null,
        providerSubscriptionId: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
    });

    it('responde 502 e mantém o plano pago quando o gateway falha', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_8');
      await stubStripeImmediateCancel('sub_test_8', 500);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });

      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({
        message: 'Não foi possível cancelar a cobrança no gateway de pagamento. Seu plano não foi alterado; tente novamente.',
      });
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.pro, providerSubscriptionId: 'sub_test_8' });
    });

    it('webhook customer.subscription.deleted que chega depois do cancelamento imediato é aceito sem efeito', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_9');
      await stubStripeImmediateCancel('sub_test_9', 200);

      const downgrade = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });
      expect(downgrade.statusCode).toBe(200);
      expect(await findWiremockRequests(WIREMOCK_URL, '/v1/subscriptions/sub_test_9')).toHaveLength(1);

      const rawBody = JSON.stringify({
        id: 'evt_canceled_after_downgrade',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_test_9', metadata: { userId: user.userId } } },
      });
      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.free, providerSubscriptionId: null });
    });
  });
```

- [ ] **Passo 3: Rodar e ver falhar**

```powershell
cd billing-service
npm test -- src/modules/billing/billing.service.test.ts
```

Esperado: FAIL em `'cancels the gateway subscription immediately...'` (`cancelSubscription` nunca chamado) e em `'keeps the paid plan...'` (recebe `{ userResponse: ... }`). Os outros dois já passam.

```powershell
npm run test:integration -- src/test/integration/payments.test.ts
```

Esperado: FAIL. No primeiro teste, a WireMock recebe 0 chamadas para `/v1/subscriptions/sub_test_7` e `providerSubscriptionId` continua `'sub_test_7'`. No segundo, o status vem 200 em vez de 502. No terceiro, a WireMock também recebe 0 chamadas.

- [ ] **Passo 4: Implementar o service**

Em `billing-service/src/modules/billing/billing.service.ts`:

(a) Acrescente os imports, logo depois de `import { notifyUser } from '../../lib/notify-user';`:

```ts
import { createServiceLogger } from '../../lib/logger-instance';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
```

(b) Logo depois de `const FAMILY_MAX_MEMBERS = 4;` (Tarefa 1.4), acrescente:

```ts
const logger = createServiceLogger('BillingService');
```

(c) Logo depois do tipo `ActivateTrialResult` (Tarefa 1.5), acrescente:

```ts
export type UpdateCurrentPlanResult =
  | { userResponse: SubscriptionInfo }
  | { planNotFound: true }
  | { checkoutRequired: true }
  | { providerCancelFailed: true };

/** Campos de vínculo com o gateway, limpos quando a assinatura deixa de ser cobrada. */
const PROVIDER_UNLINK = {
  provider: null,
  providerCustomerId: null,
  providerSubscriptionId: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
} as const;
```

(d) Substitua o método `updateCurrentPlan` inteiro por:

```ts
  async updateCurrentPlan(userId: string, planType: PlanType): Promise<UpdateCurrentPlanResult> {
    // Com billing real ligado, planos pagos só podem ser ativados via checkout no gateway
    // (POST /subscriptions/checkout). Esta rota legada continua valendo para voltar ao FREE:
    // se a assinatura estiver ligada ao gateway, ela é cancelada lá na hora (o acesso também
    // cai na hora) antes do downgrade local. Se o gateway falhar, nada muda aqui, para não
    // deixar o usuário cobrado e sem acesso.
    if (env.PAYMENTS_ENABLED && planType !== PlanType.FREE) {
      return { checkoutRequired: true };
    }

    const [plan, existingSubscription] = await Promise.all([
      prisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true, name: true },
      }),
      prisma.userSubscription.findUnique({
        where: { userId },
        select: {
          hadTrial: true,
          status: true,
          providerSubscriptionId: true,
          plan: { select: { type: true, name: true } },
        },
      }),
    ]);

    if (!plan || !plan.isActive) {
      return { planNotFound: true };
    }

    const providerSubscriptionId = plan.type === PlanType.FREE
      ? existingSubscription?.providerSubscriptionId ?? null
      : null;

    if (providerSubscriptionId) {
      try {
        await getPaymentProvider().cancelSubscription(providerSubscriptionId, false);
      } catch (err) {
        logger.error({ err }, 'Cancelamento no gateway falhou; downgrade para FREE abortado');
        return { providerCancelFailed: true };
      }
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    await prisma.userSubscription.upsert({
      where: { userId },
      create: {
        userId,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
      update: {
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
        ...(providerSubscriptionId ? PROVIDER_UNLINK : {}),
      },
    });

    if (plan.type === PlanType.FAMILY) {
      await this.ensureFamilyGroup(userId);
    }

    await this.notifyOwnerAndFamily(userId);

    if (existingSubscription?.plan && existingSubscription.plan.type !== plan.type) {
      await notifyUser(userId, {
        templateKey: 'plan-changed',
        templateData: {
          previousPlanName: existingSubscription.plan.name,
          newPlanName: plan.name,
          effectiveDate: new Date().toISOString(),
          direction: PLAN_RANK[plan.type] >= PLAN_RANK[existingSubscription.plan.type] ? 'upgrade' : 'downgrade',
        },
        subject: `Seu plano FinWise foi atualizado para ${plan.name}`,
        fallbackBody: `Seu plano mudou de ${existingSubscription.plan.name} para ${plan.name}.`,
        idempotencyKey: `plan-changed:${userId}:${plan.type}:${new Date().toISOString().slice(0, 16)}`,
      });
    }

    return { userResponse: await this.getSubscriptionInfo(userId) };
  }
```

- [ ] **Passo 5: Rodar os unitários e ver passar**

```powershell
npm test -- src/modules/billing
```

Esperado: PASS, inclusive `billing.service.payments-flag.test.ts`, que mocka o `env` e não chega ao gateway.

- [ ] **Passo 6: Implementar rota e controller**

Em `billing-service/src/modules/billing/billing.routes.ts`, troque o bloco `response` da rota `PUT /subscriptions/me/plan` (linhas 69-73):

```ts
        response: {
          200: subscriptionInfoSchema,
          402: z.object({ message: z.string(), checkoutRequired: z.literal(true) }),
          404: z.object({ message: z.string() }),
        },
```

por:

```ts
        response: {
          200: subscriptionInfoSchema,
          402: z.object({ message: z.string(), checkoutRequired: z.literal(true) }),
          404: z.object({ message: z.string() }),
          502: z.object({ message: z.string() }),
        },
```

Em `billing-service/src/modules/billing/billing.controller.ts`, no método `updateCurrentPlan`, entre o bloco `if ('checkoutRequired' in result) { ... }` (termina na linha 60) e `return reply.send(result.userResponse);`, acrescente:

```ts
    if ('providerCancelFailed' in result) {
      return reply.status(502).send({
        message: 'Não foi possível cancelar a cobrança no gateway de pagamento. Seu plano não foi alterado; tente novamente.',
      });
    }

```

- [ ] **Passo 7: Rodar e ver passar**

```powershell
npm run typecheck
npm run test:integration -- src/test/integration/payments.test.ts src/test/integration/family-group.test.ts src/test/integration/subscriptions.test.ts
```

Esperado: typecheck sem erros e PASS nas três suítes. `family-group` e `subscriptions` exercitam o downgrade sem gateway.

- [ ] **Passo 8: Commit**

```powershell
git add src/modules/billing/billing.service.ts src/modules/billing/billing.service.test.ts src/modules/billing/billing.routes.ts src/modules/billing/billing.controller.ts src/test/integration/payments.test.ts
git commit -m @'
fix(billing): voltar para FREE cancela a assinatura no gateway; 502 sem downgrade se falhar (bug 4)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 1.12: Verificação da Fase 1

**Files:**
- Nenhum arquivo de código. Só comandos.

**Interfaces:**
- Consumes: todas as tarefas anteriores.
- Produces: evidência de que a fase está pronta.

- [ ] **Passo 1: Cobertura e tipos do billing-service**

```powershell
cd billing-service
npm run typecheck
npm run test:coverage
```

Esperado: typecheck sem erros e `Jest: "global" coverage threshold` sem falha, ou seja, statements, branches, functions e lines ≥ 90%. Se branches ficar abaixo de 90%, abra `coverage/lcov-report/index.html`, ache os ramos novos sem teste em `billing.service.ts`, `stripe.provider.ts` ou `payment.service.ts`, escreva o teste que falta no arquivo `*.test.ts` correspondente e repita o comando.

- [ ] **Passo 2: Integração do billing-service**

```powershell
npm run test:integration
```

Esperado: PASS em todas as suítes de `src/test/integration/`.

- [ ] **Passo 3: notification-service**

```powershell
cd ..\notification-service
npm run typecheck
npm run test:coverage
npm run test:integration
```

Esperado: typecheck sem erros, cobertura ≥ 90% e integração PASS.

- [ ] **Passo 4: Consumidores e lint**

```powershell
cd ..\auth-service; npm test; npm run typecheck
cd ..\core-finance-service; npm test; npm run typecheck
cd ..\ai-service; npm test; npm run typecheck
cd ..
npm run lint
```

Esperado: PASS e typecheck limpo nos três serviços, e `eslint .` sem erros na raiz.

- [ ] **Passo 5: Recriar os containers do billing e do notification**

Pré-requisitos:
- A Fase 0 está concluída: o build de imagem no Podman funciona.
- O resto do stack já está no ar conforme `e2e/README.md` (infra, auth, core-finance, ai, wealth, admin e gateway).
- Os containers de billing e notification serão substituídos pelos do worktree.

Da raiz do worktree, no PowerShell:

```powershell
$env:E2E_NODE_ENV='integration-test'
$env:PAYMENTS_ENABLED='false'
podman compose -f billing-service/docker-compose.yml up -d --build --force-recreate
podman compose -f notification-service/docker-compose.yml up -d --build --force-recreate
podman exec billing-service printenv NODE_ENV
podman exec billing-service printenv PAYMENTS_ENABLED
```

Esperado: os dois `up` terminam sem erro, e os `printenv` imprimem `integration-test` e `false`. Se o build falhar com `EAI_AGAIN registry.npmjs.org`, repita o comando (ver `e2e/README.md`, passo 5).

- [ ] **Passo 6: E2E dos bugs 2 e 10**

```powershell
cd e2e
$env:E2E_SEM_PAGAMENTO='1'
npx playwright test billing-variacoes.spec.ts:21 familia
```

Esperado: 3 passed.
- `trial de 7 dias direto para usuario novo (bug 2)`: 201 sem o `PUT FREE`, assunto `Seu trial Pro de 7 dias comecou` no Mailpit e 409 no segundo pedido.
- `plano Familia: convite, dados compartilhados e remocao`.
- `trial de 7 dias do plano Familia (bug 10)`: `effectivePlanType` `FAMILY`.

Os testes `@bug` 1, 3 e 4 dependem do Stripe e ficam para a Fase 6. A conversão dos `@bug` em testes normais e a remoção dos contornos `PUT FREE` do E2E também são da Fase 6.

Sem commit nesta tarefa.
## Fase 2 — core-finance-service (bug 5 e bug 9 no upload)

**Objetivo:** `POST /transactions/upload` passa a gravar despesas como `expense` (bug 5) e deixa de mandar dados ao ai-service quando o usuário desligou `aiProcessing` (bug 9).

**Arquitetura:**
- Bug 5 fica em `TransactionService.processUpload`. O `type` do parser determinístico é repassado ao ai-service, como já faz `invoice.service.ts:58-63`. No fallback por IA, o `type` sai do sinal do valor e o valor vai em módulo, em centavos.
- Bug 9 fica em `TransactionController.upload`, que reusa `invoiceService.checkAiConsent` antes de ler o arquivo, com a mesma resposta 403 de `invoice.controller.ts:8-14`. A assinatura de `processUpload` não muda.

**Diretório de trabalho:** todos os comandos `npm`/`npx`/`git` rodam em PowerShell a partir de
`C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24\core-finance-service`, salvo quando a tarefa indicar outro diretório.

**Notas de execução (não mudam decisões do plano):**
- O worktree não tem `node_modules` nem `.env`. Sem `.env`, qualquer suíte unitária que importa `src/app.ts` quebra com `Invalid environment variables.`. O motivo é que `jest.setup.ts:10` define `AI_SERVICE_URL`, mas `src/config/env.ts:16` exige `IA_SERVICE_URL`. Isso já acontece hoje com `analytics.routes.test.ts`: confirmei rodando a suíte sem `.env` no cwd. A Tarefa 2.3 cria uma suíte que importa o app, e a Tarefa 2.4 exige `test:coverage` verde. Por isso a Tarefa 2.0 corrige o `jest.setup.ts`, no mesmo padrão da correção já feita no auth-service (commit `d49c954`).
- O plano pede um "unitário do controller". O serviço não tem nenhum `*.controller.test.ts`: o padrão local para testar um handler é `app.inject` com os clientes mockados (`src/modules/analytics/analytics.routes.test.ts`). A Tarefa 2.3 segue esse padrão. O controller continua fora da cobertura (`jest.config.js:34`).
- A Fase 3 (3.3) pode acrescentar `userId` ao body de `/internal/extract`. Se isso acontecer, é lá que muda a chamada `aiServiceClient.extractTransactions(text)` desta fase. A Fase 2 não mexe na assinatura do cliente.

---

### Tarefa 2.0: Preparar o worktree e corrigir `IA_SERVICE_URL` no `jest.setup.ts`

**Files:**
- Modify: `core-finance-service/jest.setup.ts:10`
- Test: `core-finance-service/src/modules/analytics/analytics.routes.test.ts` (existente, sem alteração)

**Interfaces:**
- Consumes: `src/config/env.ts` (`IA_SERVICE_URL: z.url()`, linha 16).
- Produces: `process.env.IA_SERVICE_URL` com default nos testes unitários. Suítes que importam `src/app.ts` rodam sem `.env`, e a Tarefa 2.3 depende disso.

- [ ] **Passo 1: instalar as dependências e gerar o Prisma Client no worktree**

```powershell
npm ci
npx prisma generate
```

Esperado: os dois terminam sem erro e `node_modules` passa a existir.

- [ ] **Passo 2: confirmar que o worktree não tem `.env` (sem isso o vermelho do passo 3 não aparece)**

```powershell
Test-Path .env
```

Esperado: `False`. Se der `True`, pule o passo 3, faça o passo 4 e siga para o passo 5. O `.env` local mascara o defeito, mas o CI (`.github/workflows/ci.yml:193`) roda sem `.env`.

- [ ] **Passo 3: rodar a suíte que importa o app e ver falhar**

```powershell
npm test -- src/modules/analytics/analytics.routes.test.ts
```

Falha esperada: `Test suite failed to run` com `Invalid environment variables.` em `src/config/env.ts:24`.

- [ ] **Passo 4: corrigir o nome da variável em `jest.setup.ts:10`**

Trocar:

```ts
process.env.AI_SERVICE_URL ??= 'http://localhost:3004';
```

por:

```ts
process.env.IA_SERVICE_URL ??= 'http://localhost:3004';
```

(`AI_SERVICE_URL` não é lido em nenhum ponto do core-finance.)

- [ ] **Passo 5: rodar de novo e ver passar**

```powershell
npm test -- src/modules/analytics/analytics.routes.test.ts
```

Esperado: `Tests: 6 passed`.

- [ ] **Passo 6: commit**

```powershell
git add jest.setup.ts
git commit -m @'
fix(core-finance): jest.setup define IA_SERVICE_URL para suites que importam o app

O env.ts exige IA_SERVICE_URL, mas o setup definia AI_SERVICE_URL (nome
inexistente no servico). Sem .env, analytics.routes.test.ts quebrava com
"Invalid environment variables".

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 2.1: Bug 5, o upload repassa o `type` do parser ao ai-service

**Files:**
- Modify: `core-finance-service/src/modules/transactions/transaction.service.ts:12` (import) e `:507-515` (declaração e mapeamento do parser)
- Test: `core-finance-service/src/modules/transactions/transaction.service.test.ts`, bloco `describe('TransactionService.processUpload')` (`:412-489`), com inserção depois da linha 488
- Test: `core-finance-service/src/test/integration/transactions.test.ts`, import da linha 10 e novo `describe` depois da linha 464

**Interfaces:**
- Consumes:
  - `InvoiceParserService.parse()`, que devolve `ExtractedTransaction[]` com `type: 'expense' | 'income'` (`invoice.parser.service.ts:7-12`);
  - `AiTransaction` (`lib/ai-service.client.ts:5-10`);
  - `aiServiceClient.categorize(userId, AiTransaction[], AiCategory[])`.
- Produces:
  - `processUpload` monta `extractedTransactions: AiTransaction[]` com `type` preenchido a partir do parser;
  - o helper de teste unitário `categorizeLikeAiService()` e `createdTypes()`, que a Tarefa 2.2 reusa;
  - o helper de integração `multipartCsv(boundary, filename, csv)`, que a Tarefa 2.3 reusa.

- [ ] **Passo 1: escrever o teste unitário que falha**

Em `src/modules/transactions/transaction.service.test.ts`, dentro do `describe('TransactionService.processUpload', ...)`, logo depois do último `it` (que termina na linha 488 com `  });`) e antes do `});` que fecha o bloco (linha 489), inserir:

```ts

  // Emula a regra do ai-service (categorization.service.ts:556): sem `type`,
  // valor >= 0 vira income. E essa regra que transforma despesa em receita no bug 5.
  function categorizeLikeAiService() {
    aiCategorize.mockImplementation(
      async (
        _userId: string,
        transactions: Array<{ description: string; amount: number; date?: string | null; type?: 'income' | 'expense' }>,
      ) =>
        transactions.map((transaction) => ({
          ...transaction,
          type: transaction.type ?? (transaction.amount >= 0 ? 'income' : 'expense'),
          categoryName: 'Alimentação',
          subCategoryName: 'Mercado',
          confidence: 0.9,
        })),
    );
  }

  function createdTypes(): string[] {
    return (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data.type);
  }

  it('repassa o type do parser ao ai-service e grava despesa como expense (bug 5)', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'Posto Shell', rawAmount: 15000, date: '2026-09-11', type: 'expense' },
      { rawDescription: 'Estorno', rawAmount: 2000, date: '2026-09-12', type: 'income' },
    ]);
    categorizeLikeAiService();
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(aiCategorize).toHaveBeenCalledWith(
      'user-1',
      [
        { description: 'Posto Shell', amount: 15000, date: '2026-09-11', type: 'expense' },
        { description: 'Estorno', amount: 2000, date: '2026-09-12', type: 'income' },
      ],
      CATEGORIES,
    );
    expect(createdTypes()).toEqual(['expense', 'income']);
  });
```

- [ ] **Passo 2: rodar e ver falhar**

```powershell
npm test -- src/modules/transactions/transaction.service.test.ts -t "bug 5"
```

Falha esperada: `expect(jest.fn()).toHaveBeenCalledWith(...expected)`. O diff mostra que os objetos recebidos não têm `"type": "expense"` nem `"type": "income"`.

- [ ] **Passo 3: escrever o teste de integração que falha**

Em `src/test/integration/transactions.test.ts`, trocar o import da linha 10:

```ts
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';
```

por:

```ts
import {
  findWiremockRequests,
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAiCategorize,
  stubAuthConsent,
  stubBillingFeatures,
} from './helpers/wiremock';
```

No fim do arquivo, depois do `});` que fecha `describe('Jornada: feature-gate de upload (ai_categorization)', ...)` (linha 464), acrescentar:

```ts

function multipartCsv(boundary: string, filename: string, csv: string): string {
  return [
    `--${boundary}`,
    `Content-Disposition: form-data; name="file"; filename="${filename}"`,
    'Content-Type: text/csv',
    '',
    csv,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

describe('Jornada: upload direto de extrato (bugs 5 e 9)', () => {
  it('envia o type do parser ao ai-service e grava a despesa como expense (bug 5)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, true);
    await stubAiCategorize(WIREMOCK_URL, [
      {
        description: 'Padaria Integracao',
        amount: 1250,
        date: '2026-09-10',
        type: 'expense',
        categoryId: cats.parentId,
        categoryName: 'Alimentacao',
        subCategoryId: cats.subId,
        subCategoryName: 'Restaurantes',
        confidence: 0.9,
      },
    ]);

    const boundary = 'upload-boundary-bug5';
    const res = await app.inject({
      method: 'POST',
      url: '/transactions/upload',
      headers: {
        ...authHeader(user.token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartCsv(boundary, 'extrato.csv', 'data;descricao;valor\n10/09/2026;Padaria Integracao;12,50\n'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().uploaded).toHaveLength(1);

    const calls = (await findWiremockRequests(WIREMOCK_URL, '/internal/categorize'))
      .filter((call) => call.request.bodyAsJson?.userId === user.userId);
    expect(calls).toHaveLength(1);
    expect(calls[0].request.bodyAsJson?.transactions).toEqual([
      { description: 'Padaria Integracao', amount: 1250, date: '2026-09-10', type: 'expense' },
    ]);

    const rows = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(rows.map((row) => row.type)).toEqual(['expense']);
  });
});
```

- [ ] **Passo 4: rodar a integração e ver falhar**

É preciso ter o Podman no ar. O script sobe Postgres, Redis e WireMock e derruba tudo no fim.

```powershell
npm run test:integration -- src/test/integration/transactions.test.ts
```

Falha esperada: só o teste novo falha, com `expect(received).toEqual(expected)` e o diff mostrando que falta `"type": "expense"` no objeto enviado ao `/internal/categorize`. Os demais testes do arquivo passam.

- [ ] **Passo 5: implementação mínima**

Em `src/modules/transactions/transaction.service.ts`, linha 12, trocar:

```ts
import type { ExistingCategory, ExtractedTransaction } from '../../lib/ai-service.client';
```

por:

```ts
import type { AiTransaction, ExistingCategory } from '../../lib/ai-service.client';
```

Nas linhas 507-515, trocar:

```ts
    let extractedTransactions: ExtractedTransaction[] = [];

    try {
      const parsed = await this.parserService.parse(buffer, mimetype, filename);
      extractedTransactions = parsed.map((transaction) => ({
        description: transaction.rawDescription,
        amount: transaction.rawAmount,
        date: transaction.date,
      }));
```

por:

```ts
    let extractedTransactions: AiTransaction[] = [];

    try {
      const parsed = await this.parserService.parse(buffer, mimetype, filename);
      // O parser ja sabe se e despesa ou receita; sem o `type`, o ai-service
      // deduz income de todo valor positivo (bug 5).
      extractedTransactions = parsed.map((transaction) => ({
        description: transaction.rawDescription,
        amount: transaction.rawAmount,
        date: transaction.date,
        type: transaction.type,
      }));
```

O alias `ExtractedTransaction` continua exportado em `lib/ai-service.client.ts:183`. Ele só deixa de ser usado aqui, e nada mais muda naquele arquivo.

- [ ] **Passo 6: rodar os testes e o typecheck e ver passar**

```powershell
npm test -- src/modules/transactions/transaction.service.test.ts
npm run typecheck
npm run test:integration -- src/test/integration/transactions.test.ts
```

Esperado: tudo verde em `transaction.service.test.ts`, inclusive os 4 testes antigos do `processUpload`; `tsc --noEmit` sem erros; e o arquivo de integração todo verde.

- [ ] **Passo 7: commit**

```powershell
git add src/modules/transactions/transaction.service.ts src/modules/transactions/transaction.service.test.ts src/test/integration/transactions.test.ts
git commit -m @'
fix(core-finance): upload repassa o type do parser ao ai-service (bug 5)

processUpload descartava o type devolvido pelo InvoiceParserService e o
ai-service deduzia income de todo valor positivo. Agora o mapeamento
segue invoice.service.ts e usa AiTransaction, que ja tem type.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 2.2: Bug 5, o fallback por IA deriva o `type` do sinal e manda o valor absoluto

**Files:**
- Modify: `core-finance-service/src/modules/transactions/transaction.service.ts`, bloco `if (extractedTransactions.length === 0)`. Eram as linhas 521-529; depois da Tarefa 2.1 são as linhas 524-532.
- Test: `core-finance-service/src/modules/transactions/transaction.service.test.ts`, no mesmo bloco `processUpload`, depois do teste criado na Tarefa 2.1

**Interfaces:**
- Consumes:
  - `aiServiceClient.extractTransactions(text)`, que devolve `AiExtractedTransaction[]` em reais, com gasto negativo e ganho positivo, como pede o prompt em `ai-service/src/modules/categorization/categorization.service.ts:592`;
  - `categorizeLikeAiService()` e `createdTypes()` da Tarefa 2.1.
- Produces: no fallback, `extractedTransactions` vira um `AiTransaction[]` com `amount` absoluto em centavos e `type` `'expense'` quando `amount < 0`, `'income'` quando não.

- [ ] **Passo 1: escrever o teste que falha**

Logo depois do `it('repassa o type do parser ao ai-service e grava despesa como expense (bug 5)', ...)` criado na Tarefa 2.1, ainda dentro do `describe('TransactionService.processUpload', ...)`, inserir:

```ts

  it('no fallback por IA deriva o type do sinal e envia o valor absoluto em centavos (bug 5)', async () => {
    mockParse.mockResolvedValue([]);
    extractText.mockResolvedValue('texto extraido');
    aiExtract.mockResolvedValue([
      { description: 'Loja', amount: -30.5, date: '2026-05-10' },
      { description: 'Pix recebido', amount: 100, date: '2026-05-11' },
    ]);
    categorizeLikeAiService();
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    await service.processUpload('user-1', buffer, 'application/pdf', 'a.pdf', log);

    expect(aiExtract).toHaveBeenCalledWith('texto extraido');
    expect(aiCategorize).toHaveBeenCalledWith(
      'user-1',
      [
        { description: 'Loja', amount: 3050, date: '2026-05-10', type: 'expense' },
        { description: 'Pix recebido', amount: 10000, date: '2026-05-11', type: 'income' },
      ],
      CATEGORIES,
    );
    expect(createdTypes()).toEqual(['expense', 'income']);
  });
```

- [ ] **Passo 2: rodar e ver falhar**

```powershell
npm test -- src/modules/transactions/transaction.service.test.ts -t "fallback por IA"
```

Falha esperada: `toHaveBeenCalledWith`. O diff mostra `"amount": -3050` sem `type` no primeiro item e `"amount": 10000` sem `type` no segundo.

- [ ] **Passo 3: implementação mínima**

Em `src/modules/transactions/transaction.service.ts`, trocar o bloco:

```ts
    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, filename);
      extractedTransactions = await aiServiceClient.extractTransactions(text);
      extractedTransactions = extractedTransactions.map((transaction) => ({
        ...transaction,
        amount: Math.round(transaction.amount * 100),
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }
```

por:

```ts
    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, filename);
      // O prompt de extracao do ai-service devolve gastos negativos e ganhos
      // positivos, em reais: o sinal vira o `type` e o valor segue em modulo.
      const aiExtracted = await aiServiceClient.extractTransactions(text);
      extractedTransactions = aiExtracted.map((transaction): AiTransaction => ({
        description: transaction.description,
        amount: Math.round(Math.abs(transaction.amount) * 100),
        date: transaction.date,
        type: transaction.amount < 0 ? 'expense' : 'income',
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }
```

- [ ] **Passo 4: rodar e ver passar**

```powershell
npm test -- src/modules/transactions/transaction.service.test.ts
npm run typecheck
```

Esperado: todos verdes. O teste antigo `cai para IA quando parser falha e usa NOOP log por padrão` continua passando, porque ele não confere `type` nem `amount` da chamada. `tsc --noEmit` passa sem erros.

- [ ] **Passo 5: commit**

```powershell
git add src/modules/transactions/transaction.service.ts src/modules/transactions/transaction.service.test.ts
git commit -m @'
fix(core-finance): fallback de extracao por IA deriva o type do sinal (bug 5)

A extracao por IA devolve gasto negativo e ganho positivo. O upload
mandava o valor com sinal e sem type ao /internal/categorize; agora envia
o valor absoluto em centavos e type expense quando amount < 0.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 2.3: Bug 9, `POST /transactions/upload` exige consentimento de IA

**Files:**
- Modify: `core-finance-service/src/modules/transactions/transaction.controller.ts:1-4` (imports) e `:14-22` (`upload`)
- Create: `core-finance-service/src/modules/transactions/transaction.upload.routes.test.ts`
- Test: `core-finance-service/src/test/integration/transactions.test.ts`, com um novo `it` dentro de `describe('Jornada: upload direto de extrato (bugs 5 e 9)', ...)`, criado na Tarefa 2.1

**Interfaces:**
- Consumes:
  - `invoiceService.checkAiConsent(userId): Promise<boolean>` (`modules/invoices/invoice.service.ts:34-37`). Ele devolve `false` só quando `aiProcessing === false`; com consentimento ausente (404 no auth → `null`), devolve `true`;
  - `getInternalUserConsent` (`lib/auth-service.client.ts:52-77`);
  - `checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)`, que já roda antes do handler (`transaction.routes.ts:27`);
  - `multipartCsv` da Tarefa 2.1;
  - `findWiremockRequests` e `stubAuthConsent` (`helpers/wiremock.ts`).
- Produces: `TransactionController.upload` responde `403 { message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.', code: 'AI_PROCESSING_DISABLED' }` antes de ler o arquivo e sem chamar `processUpload`. A ordem das respostas fica 401 (JWT), depois 402 (plano), depois 403 (consentimento).

- [ ] **Passo 1: escrever o teste unitário da rota que falha**

Criar `src/modules/transactions/transaction.upload.routes.test.ts`:

```ts
jest.mock('../../lib/prisma', () => ({ prisma: {} }));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
  getInternalUserById: jest.fn(),
  getInternalNotificationPreferences: jest.fn(),
}));

jest.mock('./transaction.service', () => ({
  transactionService: { processUpload: jest.fn() },
}));

import { app } from '../../app';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { transactionService } from './transaction.service';

const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const getConsent = getInternalUserConsent as jest.Mock;
const processUpload = transactionService.processUpload as jest.Mock;

const userId = '5c1f7d2e-8a4b-4c3d-9e6f-1a2b3c4d5e6f';
const boundary = 'upload-unit-boundary';

function uploadCsv() {
  const token = app.jwt.sign({ sub: userId });
  const payload = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="extrato.csv"',
    'Content-Type: text/csv',
    '',
    'data;descricao;valor\n10/09/2026;Padaria;12,50',
    `--${boundary}--`,
    '',
  ].join('\r\n');

  return app.inject({
    method: 'POST',
    url: '/transactions/upload',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  });
}

describe('POST /transactions/upload — consentimento de IA (bug 9)', () => {
  beforeAll(async () => {
    await app.ready();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    hasFeatureAccess.mockResolvedValue(true);
  });

  afterAll(async () => {
    await app.close();
  });

  it('responde 403 AI_PROCESSING_DISABLED e nao processa o arquivo quando aiProcessing=false', async () => {
    getConsent.mockResolvedValue({
      cookiesFunctional: true,
      cookiesAnalytics: true,
      marketingEmails: false,
      aiProcessing: false,
      updatedAt: '2026-09-24T00:00:00.000Z',
    });

    const response = await uploadCsv();

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
      code: 'AI_PROCESSING_DISABLED',
    });
    expect(getConsent).toHaveBeenCalledWith(userId);
    expect(processUpload).not.toHaveBeenCalled();
  });

  it('processa o upload quando o auth nao tem registro de consentimento (null)', async () => {
    getConsent.mockResolvedValue(null);
    processUpload.mockResolvedValue({ uploaded: [] });

    const response = await uploadCsv();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ uploaded: [] });
    expect(processUpload).toHaveBeenCalledWith(userId, expect.any(Buffer), 'text/csv', 'extrato.csv', expect.anything());
  });

  it('checa o plano antes do consentimento: sem ai_categorization responde 402 sem consultar o auth', async () => {
    hasFeatureAccess.mockResolvedValue(false);

    const response = await uploadCsv();

    expect(response.statusCode).toBe(402);
    expect(response.json()).toMatchObject({ featureKey: 'ai_categorization' });
    expect(getConsent).not.toHaveBeenCalled();
    expect(processUpload).not.toHaveBeenCalled();
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

```powershell
npm test -- src/modules/transactions/transaction.upload.routes.test.ts
```

Falha esperada: só o primeiro teste falha, com `Expected: 403` / `Received: 200`, porque hoje o controller chama `processUpload` sem olhar o consentimento. Os outros dois já passam e servem de guarda: o caminho feliz e a ordem 402 antes de 403.

- [ ] **Passo 3: escrever o teste de integração que falha**

Em `src/test/integration/transactions.test.ts`, dentro de `describe('Jornada: upload direto de extrato (bugs 5 e 9)', ...)`, depois do `it` do bug 5, acrescentar:

```ts

  it('responde 403 sem consentimento de IA e nao chama o ai-service (bug 9)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, false);

    const boundary = 'upload-boundary-bug9';
    const res = await app.inject({
      method: 'POST',
      url: '/transactions/upload',
      headers: {
        ...authHeader(user.token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartCsv(boundary, 'extrato.csv', `data;descricao;valor\n10/09/2026;Sem consentimento ${user.userId};12,50\n`),
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({
      message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
      code: 'AI_PROCESSING_DISABLED',
    });

    const categorizeCalls = (await findWiremockRequests(WIREMOCK_URL, '/internal/categorize'))
      .filter((call) => call.request.bodyAsJson?.userId === user.userId);
    const extractCalls = (await findWiremockRequests(WIREMOCK_URL, '/internal/extract'))
      .filter((call) => String(call.request.bodyAsJson?.text ?? '').includes(user.userId));
    expect(categorizeCalls).toHaveLength(0);
    expect(extractCalls).toHaveLength(0);

    expect(await prisma.importedFile.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });
```

Sobre os filtros:
- O journal do WireMock não é limpo por `resetWiremock`, que só apaga os mappings. Por isso os filtros usam o `userId`, que vai no body do `/internal/categorize`, e o texto do arquivo, que leva o `userId` na descrição e é o que o `/internal/extract` receberia.
- O arquivo tem uma linha de CSV válida de propósito: sem a checagem, o parser a leria e o `/internal/categorize` seria chamado com esse `userId`.

- [ ] **Passo 4: rodar a integração e ver falhar**

```powershell
npm run test:integration -- src/test/integration/transactions.test.ts
```

Falha esperada: só o teste novo falha, com `Expected: 403` / `Received: 200`. Hoje o upload segue, o `/internal/categorize` sem stub cai no fallback `Outros` e a importação é gravada.

- [ ] **Passo 5: implementação mínima**

Em `src/modules/transactions/transaction.controller.ts`, trocar os imports das linhas 1-4:

```ts
import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import { bulkTransactionSchema, listTransactionsSchema } from './transaction.schema';
import { transactionService } from './transaction.service';
```

por:

```ts
import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import { invoiceService } from '../invoices/invoice.service';
import { bulkTransactionSchema, listTransactionsSchema } from './transaction.schema';
import { transactionService } from './transaction.service';
```

E trocar o método `upload` (linhas 14-22):

```ts
  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const { sub: userId } = request.user as { sub: string };
    const buffer = await file.toBuffer();
    const result = await transactionService.processUpload(userId, buffer, file.mimetype, file.filename, request.log as any);
    return reply.send(result);
  }
```

por:

```ts
  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    // Mesma regra de /invoices/parse: sem consentimento, nada do arquivo chega ao ai-service.
    const hasConsent = await invoiceService.checkAiConsent(userId);
    if (!hasConsent) {
      return reply.status(403).send({
        message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
    }

    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const buffer = await file.toBuffer();
    const result = await transactionService.processUpload(userId, buffer, file.mimetype, file.filename, request.log as any);
    return reply.send(result);
  }
```

Se o auth falhar (5xx ou timeout), `getInternalUserConsent` lança, e o erro vai para o handler global como 500. É o mesmo comportamento de `/invoices/parse`: fail-closed, porque nada é enviado à IA.

- [ ] **Passo 6: rodar e ver passar**

```powershell
npm test -- src/modules/transactions/transaction.upload.routes.test.ts
npm run typecheck
npm run test:integration -- src/test/integration/transactions.test.ts
```

Esperado: os 3 testes unitários passam, `tsc --noEmit` sai sem erros e o arquivo de integração fica todo verde, inclusive os dois testes de `upload direto de extrato`.

- [ ] **Passo 7: commit**

```powershell
git add src/modules/transactions/transaction.controller.ts src/modules/transactions/transaction.upload.routes.test.ts src/test/integration/transactions.test.ts
git commit -m @'
fix(core-finance): upload exige consentimento de IA antes de processar (bug 9)

POST /transactions/upload mandava o extrato ao ai-service sem checar
aiProcessing. O controller agora reusa invoiceService.checkAiConsent e
responde 403 AI_PROCESSING_DISABLED, como /invoices/parse, antes de ler
o arquivo.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
'@
```

---

### Tarefa 2.4: Verificação da Fase 2

**Files:** nenhum arquivo muda. Se algum passo falhar, volte à tarefa correspondente.

**Interfaces:**
- Consumes: os commits das Tarefas 2.0 a 2.3 e o stack de dev descrito em `e2e/README.md` (Pré-requisitos). Auth, billing, ai e notification precisam estar no ar via `podman compose`, com `E2E_NODE_ENV=integration-test`, e o billing com `PAYMENTS_ENABLED=false`.
- Produces: evidência de cobertura ≥ 90%, integração verde e o E2E do bug 5 verde contra o container recriado.

- [ ] **Passo 1: suíte unitária completa com cobertura**

```powershell
npm run test:coverage
```

Esperado: todas as suítes passam. Na linha `All files`, `% Stmts`, `% Branch`, `% Funcs` e `% Lines` ficam ≥ 90 e o Jest sai com código 0. Se ficar abaixo de 90, o Jest imprime `coverage threshold for ... not met` e sai com código 1.

- [ ] **Passo 2: typecheck e build**

```powershell
npm run typecheck
npm run build
```

Esperado: os dois sem erros.

- [ ] **Passo 3: integração completa**

```powershell
npm run test:integration
```

Esperado: todas as suítes de `src/test/integration/` passam, e o script derruba os containers no fim.

- [ ] **Passo 4: lint na raiz do worktree**

Em `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`:

```powershell
if (-not (Test-Path node_modules)) { npm ci }
npm run lint
```

Esperado: `eslint .` sem erros.

- [ ] **Passo 5: recriar o container do core-finance com o código da branch**

Na raiz do worktree (`C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`):

```powershell
$env:E2E_NODE_ENV='integration-test'
podman compose -f core-finance-service/docker-compose.yml up -d --build --force-recreate
podman exec core-finance-service printenv NODE_ENV
```

Esperado: o build termina, o container sobe e o `printenv` imprime `integration-test`. Se o `npm ci` do build falhar com `EAI_AGAIN registry.npmjs.org`, é o DNS do Podman tratado na Fase 0. Repita o comando.

- [ ] **Passo 6: E2E do bug 5 contra o container novo**

Em `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24\e2e`:

```powershell
if (-not (Test-Path node_modules)) { npm install }
if (-not (Test-Path .env)) { Copy-Item C:\Users\mario\projetos\financas\e2e\.env .env }
$env:E2E_SEM_PAGAMENTO='1'
npx playwright test importacao-ia
```

Esperado:
- `upload direto grava despesas como despesa (bug 5)` passa. `GET /transactions` devolve `['expense', 'expense']`. O teste já chama `consentirIa` antes do upload, então a checagem do bug 9 não o bloqueia.
- `importacao de extrato pelo fluxo do app` e `analytics avancado com PRO` passam.
- `insights logo apos o upgrade, sem renovar o token (bug 7)` continua vermelho. É da Fase 3, não é regressão.
- `insights de IA` pode falhar de forma intermitente com 500. É o bug 11, também da Fase 3.

Para isolar só o que esta fase precisa deixar verde:

```powershell
npx playwright test importacao-ia -g "upload direto|importacao de extrato"
```

Esperado: `2 passed`.

- [ ] **Passo 7: conferir o estado do git**

Na raiz do worktree:

```powershell
git status --short
git log --oneline -4
```

Esperado: a árvore limpa e os quatro commits da fase no topo:
- `fix(core-finance): upload exige consentimento de IA antes de processar (bug 9)`
- `fix(core-finance): fallback de extracao por IA deriva o type do sinal (bug 5)`
- `fix(core-finance): upload repassa o type do parser ao ai-service (bug 5)`
- `fix(core-finance): jest.setup define IA_SERVICE_URL para suites que importam o app`

A conversão do teste `@bug` 5 em teste normal e o novo E2E de upload sem consentimento → 403 ficam para a Fase 6, como está no plano aprovado.
## Fase 3 — ai-service (bugs 7, 11 e 9 nos insights)

> **⚠️ Conflito com o plano (ajuste mínimo).** O consentimento `aiProcessing` nasce `false` no auth-service (`auth-service/prisma/schema.prisma:68`, `privacy.service.ts:45`). Com o bug 9 corrigido, os E2E "insights de IA" e "insights logo apos o upgrade (bug 7)" passam a receber 403, porque não dão consentimento antes. A verificação desta fase exige esses dois testes verdes. Por isso, o item da Fase 6 "o E2E 'insights de IA' passa a chamar `consentirIa`" é antecipado para a **Tarefa 3.12** e vale para os dois testes. A retirada do `@bug` e o teste novo de 403 continuam na Fase 6.

**Objetivo:**
- **Bug 7:** o gate dos insights públicos passa a consultar o billing, e não o `planType` do JWT. O cache é invalidado por `billing.plan_updated`.
- **Bug 11:** um item fora do contrato na resposta da IA deixa de derrubar a rota com 500.
- **Bug 9:** as três rotas que mandam dados do usuário para a IA passam a respeitar o consentimento `aiProcessing`.

**Arquitetura:**
- **Gate de plano.** Usa `billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION)`, com cache Redis de 300 s. Um worker novo consome `billing.plan_updated` (grupo `ai-service-billing-events`) e apaga a chave `billing:subscription:<userId>`.
- **Validação da resposta da IA.** É feita item a item com `safeParse`, e o `type` é normalizado por `z.preprocess`. O erro próprio `InvalidAiResponseError` tem `statusCode = 502`: nas rotas internas o error handler global já responde 502, e na rota pública o controller traduz o erro.
- **Consentimento.** Um helper único, `enforceAiConsent` em `src/lib/ai-consent.ts`, segue as regras de `categorization.controller.ts:29-38`:

  | Resposta do auth-service | Resultado |
  |---|---|
  | `null` (usuário sem registro) | a requisição segue |
  | `aiProcessing: false` | 403 `{ code: 'AI_PROCESSING_DISABLED' }` |
  | erro | 503 (fail-closed) |

**Stack:** Fastify 5, Zod 4 (4.4.3 no lockfile, com o `z.preprocess` conferido), Jest 30 + ts-jest, ioredis, WireMock nos testes de integração (Podman).

**Convenções de execução:**
- **Shell e diretório.** Shell: PowerShell 5.1. Diretório-base: a raiz do worktree, `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`. Cada passo diz se o comando roda em `ai-service/`, `core-finance-service/`, `e2e/` ou na raiz.
- **Padrões de caminho no Jest.** São nomes de arquivo sem barra (ex.: `npx jest financial-insight.controller`), para não depender do separador de caminho do Windows.
- **Testes de integração.** O comando é `npm run test:integration -- <padrão>`. O script sobe Postgres :5433, Redis :6380 e WireMock :8088 no Podman e derruba tudo ao final. Leva de 1 a 3 minutos.
- **Commits.** `git add` com os caminhos explícitos. A mensagem usa here-string e termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Cobertura.** O `jest.config.js` do ai-service exclui da cobertura os `*.controller.ts`, `*.routes.ts`, `*.schema.ts`, `src/workers/**`, `billing-service.client.ts` e `auth-service.client.ts`. Os testes unitários de controller e worker desta fase servem ao TDD e não contam para os 90%. Os arquivos novos em `src/lib/` e o `financial-insight.errors.ts` contam.
- **Fase 1 no mesmo arquivo.** A Fase 1 (bug 3) altera `ai-service/src/lib/billing-service.client.ts:15` (o enum de `status`). A Tarefa 3.2 mexe em outro trecho do mesmo arquivo. Não há conflito, só atenção ao aplicar o diff.
- **Fase 2 no mesmo trecho.** A Fase 2 (bug 5) reescreve `core-finance-service/src/modules/transactions/transaction.service.ts:507-529`. A Tarefa 3.10 muda só o argumento da chamada `aiServiceClient.extractTransactions(...)`, qualquer que seja a forma final desse trecho.

---

### Tarefa 3.0: Preparar o ambiente do worktree

**Files:** nenhum arquivo versionado.

**Interfaces:**
- Consumes: `package-lock.json` de `ai-service/`, `core-finance-service/`, raiz e `e2e/`; os `.env` do checkout principal.
- Produces: `node_modules` instalados, `.env` locais (não versionados) e uma linha de base verde.

- [ ] **Passo 1: instalar as dependências que faltarem** (raiz do worktree)
  ```powershell
  if (-not (Test-Path ai-service/node_modules)) { npm --prefix ai-service ci }
  if (-not (Test-Path core-finance-service/node_modules)) { npm --prefix core-finance-service ci }
  if (-not (Test-Path node_modules)) { npm ci }
  if (-not (Test-Path e2e/node_modules)) { npm --prefix e2e ci }
  ```
  Esperado: sem erro. O `postinstall` do ai-service roda `prisma generate`.

- [ ] **Passo 2: copiar os `.env` que o compose e o E2E interpolam** (raiz do worktree)
  ```powershell
  foreach ($p in 'ai-service/.env','core-finance-service/.env','e2e/.env') {
    if (-not (Test-Path $p)) { Copy-Item "C:\Users\mario\projetos\financas\$p" $p }
  }
  ```
  Esperado: os três arquivos existem. Confira com `git status` que eles não aparecem como não rastreados. Se aparecerem, **não** os adicione em nenhum commit.

- [ ] **Passo 3: linha de base dos testes unitários** (em `ai-service/`)
  ```powershell
  npm test
  ```
  Esperado: tudo verde. Se algo falhar aqui, pare: a falha é anterior a esta fase.

---

### Tarefa 3.1: Criar `FEATURE_KEYS` no ai-service

**Files:**
- Create: `ai-service/src/lib/feature-keys.ts`
- Create: `ai-service/src/lib/feature-keys.test.ts`
- Modify: `ai-service/src/modules/categorization/categorization.controller.ts:1-4,20`
- Modify: `ai-service/src/workers/categorization.worker.ts:4,126`

**Interfaces:**
- Consumes: as chaves de `billing-service/src/lib/feature-keys.ts` (fonte da verdade).
- Produces: `FEATURE_KEYS.AI_CATEGORIZATION` (`'ai_categorization'`) e o tipo `FeatureKey`, usados nas Tarefas 3.4 e seguintes.

- [ ] **Passo 1: escrever o teste que falha**, em `ai-service/src/lib/feature-keys.test.ts`:
  ```ts
  import { FEATURE_KEYS } from './feature-keys';

  describe('FEATURE_KEYS', () => {
    it('expõe as chaves de feature do billing que o ai-service consulta', () => {
      expect(FEATURE_KEYS).toEqual({
        AI_CATEGORIZATION: 'ai_categorization',
      });
    });
  });
  ```

- [ ] **Passo 2: rodar e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest feature-keys
  ```
  Esperado: FAIL com `Cannot find module './feature-keys' from 'src/lib/feature-keys.test.ts'`.

- [ ] **Passo 3: implementação mínima**, em `ai-service/src/lib/feature-keys.ts`:
  ```ts
  /**
   * Chaves de feature do billing-service consultadas pelo ai-service.
   * Espelha `billing-service/src/lib/feature-keys.ts` (fonte da verdade), só com as chaves usadas aqui.
   */
  export const FEATURE_KEYS = {
    AI_CATEGORIZATION: 'ai_categorization',
  } as const;

  export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
  ```

- [ ] **Passo 4: trocar as strings soltas.**
  - Em `categorization.controller.ts`:
    - acrescentar `import { FEATURE_KEYS } from '../../lib/feature-keys';` depois do import de `billing-service.client`;
    - na linha 20, trocar `hasFeatureAccess(userId, 'ai_categorization')` por `hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION)`.
  - Em `workers/categorization.worker.ts`:
    - acrescentar `import { FEATURE_KEYS } from '../lib/feature-keys';` depois do import de `billing-service.client`;
    - na linha 126, fazer a mesma troca.

- [ ] **Passo 5: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest feature-keys categorization
  npm run typecheck
  ```
  Esperado: PASS em `feature-keys.test.ts`, `categorization.service*.test.ts` e `categorization.worker.test.ts`. `tsc` sem erros.

- [ ] **Passo 6: commit** (raiz do worktree)
  ```powershell
  git add ai-service/src/lib/feature-keys.ts ai-service/src/lib/feature-keys.test.ts ai-service/src/modules/categorization/categorization.controller.ts ai-service/src/workers/categorization.worker.ts
  git commit -m @'
  fix(ai-service): centraliza as chaves de feature em FEATURE_KEYS

  Prepara o gate de plano dos insights (bug 7), que reusa ai_categorization.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.2: `invalidateCache` no cliente do billing

**Files:**
- Modify: `ai-service/src/lib/billing-service.client.ts` (método novo depois de `hasFeatureAccess`, linhas 54-57)
- Test: `ai-service/src/lib/billing-service.client.test.ts`

**Interfaces:**
- Consumes: `redis.del` (`src/lib/redis.ts`).
- Produces: `BillingFeatureGateClient.invalidateCache(userId: string): Promise<void>`, que apaga `billing:subscription:<userId>` e é consumido pelo worker da Tarefa 3.3.

- [ ] **Passo 1: escrever o teste que falha.**
  - No mock de `./redis` (linhas 11-16 do teste), acrescentar `del: jest.fn(),` ao objeto `redis`.
  - Depois do último `it` do `describe('BillingFeatureGateClient')`, acrescentar:
  ```ts
    it('invalidateCache apaga a chave de features do usuário no Redis', async () => {
      (redis.del as jest.Mock).mockResolvedValue(1);

      await client.invalidateCache('user-1');

      expect(redis.del).toHaveBeenCalledWith('billing:subscription:user-1');
    });

    it('depois do invalidateCache a próxima consulta vai ao billing-service', async () => {
      const payload = {
        userId: 'user-1',
        planType: 'PRO',
        effectivePlanType: 'PRO',
        status: 'ACTIVE',
        features: [{ featureKey: 'ai_categorization', limit: null }],
        generatedAt: '2026-09-24T00:00:00.000Z',
      };
      (redis.del as jest.Mock).mockResolvedValue(1);
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => payload });

      await client.invalidateCache('user-1');
      await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  ```

- [ ] **Passo 2: rodar e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest billing-service.client
  ```
  Esperado: FAIL com `TS2339: Property 'invalidateCache' does not exist on type 'BillingFeatureGateClient'`.

- [ ] **Passo 3: implementação mínima.** Em `billing-service.client.ts`, dentro da classe e logo depois de `hasFeatureAccess`:
  ```ts
    /**
     * Chamado pelo worker de `billing.plan_updated`: a próxima checagem de feature
     * busca o plano novo no billing em vez de esperar o TTL de 300 s.
     */
    async invalidateCache(userId: string): Promise<void> {
      await redis.del(cacheKey(userId));
    }
  ```

- [ ] **Passo 4: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest billing-service.client
  ```
  Esperado: PASS, 5 testes.

- [ ] **Passo 5: commit**
  ```powershell
  git add ai-service/src/lib/billing-service.client.ts ai-service/src/lib/billing-service.client.test.ts
  git commit -m @'
  fix(ai-service): invalidateCache no cliente de feature gate do billing

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.3: Worker `billing.plan_updated` no ai-service

**Files:**
- Create: `ai-service/src/workers/billing-events.worker.ts` (cópia de `core-finance-service/src/workers/billing-events.worker.ts`)
- Create: `ai-service/src/workers/billing-events.worker.test.ts` (espelha o teste do core-finance)
- Modify: `ai-service/src/server.ts:1-4,13-23`

**Interfaces:**
- Consumes: o Redis Stream `billing.plan_updated`, com os campos `userId` e `correlationId` publicados pelo billing, e `billingFeatureGateClient.invalidateCache` da Tarefa 3.2.
- Produces: `startBillingEventsWorker(): Promise<void>` e `processBillingEvent(messageId: string, fields: string[]): Promise<void>`, com o grupo de consumo `ai-service-billing-events`.

- [ ] **Passo 1: escrever o teste que falha**, em `ai-service/src/workers/billing-events.worker.test.ts`:
  ```ts
  // O worker usa um client Redis dedicado (`new Redis(...)`, ver billing-events.worker.ts),
  // não o singleton de '../lib/redis' — por isso mockamos o módulo 'ioredis' diretamente.
  const mockRedis = {
    xgroup: jest.fn(),
    xreadgroup: jest.fn(),
    xack: jest.fn(),
  };

  jest.mock('ioredis', () => jest.fn().mockImplementation(() => mockRedis));

  jest.mock('../lib/billing-service.client', () => ({
    billingFeatureGateClient: {
      invalidateCache: jest.fn(),
    },
  }));

  jest.mock('../lib/logger-instance', () => {
    const actual = jest.requireActual('../lib/logger-instance');
    return {
      ...actual,
      createServiceLogger: jest.fn(() => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      })),
    };
  });

  import { getLogContext } from '../lib/logger-instance';
  import { billingFeatureGateClient } from '../lib/billing-service.client';
  import { processBillingEvent } from './billing-events.worker';

  const redis = mockRedis;
  const GROUP = 'ai-service-billing-events';

  describe('processBillingEvent (ai-service)', () => {
    beforeEach(() => jest.resetAllMocks());

    it('invalida o cache de features do userId quando a mensagem é válida', async () => {
      (redis.xack as jest.Mock).mockResolvedValue(1);
      (billingFeatureGateClient.invalidateCache as jest.Mock).mockResolvedValue(undefined);

      await processBillingEvent('msg-1', ['userId', 'user-abc', 'newPlanType', 'PRO', 'publishedAt', '2026-09-24T00:00:00Z']);

      expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-abc');
      expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', GROUP, 'msg-1');
    });

    it('faz xack mesmo quando invalidateCache lança erro', async () => {
      (redis.xack as jest.Mock).mockResolvedValue(1);
      (billingFeatureGateClient.invalidateCache as jest.Mock).mockRejectedValue(new Error('Redis down'));

      await processBillingEvent('msg-2', ['userId', 'user-xyz', 'newPlanType', 'FREE']);

      expect(billingFeatureGateClient.invalidateCache).toHaveBeenCalledWith('user-xyz');
      expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', GROUP, 'msg-2');
    });

    it('executa o processamento dentro do contexto recebido da mensagem', async () => {
      (redis.xack as jest.Mock).mockResolvedValue(1);
      (billingFeatureGateClient.invalidateCache as jest.Mock).mockImplementation(async () => {
        expect(getLogContext()).toEqual(expect.objectContaining({
          correlationId: 'cid-worker',
          userId: 'user-abc',
          operation: 'billing.plan_updated',
        }));
      });

      await processBillingEvent('msg-ctx', ['userId', 'user-abc', 'correlationId', 'cid-worker']);

      expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', GROUP, 'msg-ctx');
    });

    it('faz xack e pula quando userId está ausente na mensagem', async () => {
      (redis.xack as jest.Mock).mockResolvedValue(1);

      await processBillingEvent('msg-3', ['newPlanType', 'PRO']);

      expect(billingFeatureGateClient.invalidateCache).not.toHaveBeenCalled();
      expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', GROUP, 'msg-3');
    });
  });
  ```

- [ ] **Passo 2: rodar e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest billing-events.worker
  ```
  Esperado: FAIL com `Cannot find module './billing-events.worker'`.

- [ ] **Passo 3: implementação mínima**, em `ai-service/src/workers/billing-events.worker.ts`:
  ```ts
  import Redis from 'ioredis';
  import { billingFeatureGateClient } from '../lib/billing-service.client';
  import { createServiceLogger, runWithLogContextAsync } from '../lib/logger-instance';
  import { env } from '../config/env';

  /**
   * Consome `billing.plan_updated` e apaga o cache de features do usuário, para que
   * o gate dos insights (POST /ai-insights/generate) veja o plano novo na hora.
   * Cópia de core-finance-service/src/workers/billing-events.worker.ts com grupo próprio:
   * os dois serviços apagam a mesma chave no Redis compartilhado, mas o ai-service não
   * pode depender de o core-finance estar no ar para o upgrade valer.
   * Semântica de ack (xack mesmo em erro) igual à dos demais workers; a revisão
   * está registrada como "fora desta entrega" no plano da Fase 5.
   */

  // Client dedicado: XREADGROUP com BLOCK não pode compartilhar conexão com o resto da app
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });

  const STREAM = 'billing.plan_updated';
  const CONSUMER_GROUP = 'ai-service-billing-events';
  const CONSUMER_NAME = `ai-service-billing-worker-${process.pid}`;
  const BLOCK_MS = 5000;
  const logger = createServiceLogger('billing-events-worker');

  export async function startBillingEventsWorker(): Promise<void> {
    try {
      await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
      logger.info({ stream: STREAM, consumerGroup: CONSUMER_GROUP }, 'Consumer group created');
    } catch (err: any) {
      if (!err.message?.includes('BUSYGROUP')) {
        logger.warn({ err }, 'xgroup CREATE warning');
      }
    }

    logger.info({ stream: STREAM, consumerGroup: CONSUMER_GROUP, consumer: CONSUMER_NAME }, 'Worker started');

    while (true) {
      try {
        const response = (await redis.xreadgroup(
          'GROUP',
          CONSUMER_GROUP,
          CONSUMER_NAME,
          'COUNT',
          '10',
          'BLOCK',
          BLOCK_MS,
          'STREAMS',
          STREAM,
          '>',
        )) as Array<[string, Array<[string, string[]]>]> | null;

        if (!response || response.length === 0) continue;

        const [, messages] = response[0];

        for (const [messageId, fields] of messages) {
          await processBillingEvent(messageId, fields);
        }
      } catch (err: any) {
        if (err.message?.includes('NOGROUP')) {
          try {
            await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
          } catch {
            // ignora BUSYGROUP
          }
        } else {
          logger.error({ err }, 'Worker loop error');
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    }
  }

  export async function processBillingEvent(messageId: string, fields: string[]): Promise<void> {
    const parsed = parseFields(fields);
    const userId = parsed['userId'];
    const correlationId = parsed['correlationId'];

    await runWithLogContextAsync({ correlationId, userId, operation: 'billing.plan_updated' }, async () => {
      if (!userId) {
        logger.warn({ messageId }, 'Message without userId ignored');
        await redis.xack(STREAM, CONSUMER_GROUP, messageId);
        return;
      }

      try {
        await billingFeatureGateClient.invalidateCache(userId);
        logger.info({ messageId, userId }, 'Feature gate cache invalidated');
      } catch (err) {
        logger.error({ err, messageId, userId }, 'Failed to invalidate feature gate cache');
      }

      await redis.xack(STREAM, CONSUMER_GROUP, messageId);
    });
  }

  function parseFields(fields: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    for (let i = 0; i + 1 < fields.length; i += 2) {
      result[fields[i]] = fields[i + 1];
    }
    return result;
  }
  ```

- [ ] **Passo 4: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest billing-events.worker
  ```
  Esperado: PASS, 4 testes.

- [ ] **Passo 5: subir o worker no `server.ts`.**
  - Acrescentar `import { startBillingEventsWorker } from './workers/billing-events.worker';` depois do import de `insights.worker`.
  - Dentro do `if (env.NODE_ENV !== 'test')`, trocar o bloco das linhas 18-22 por:
  ```ts
        startInsightsWorker().catch((err) => {
          app.log.error(err, '[InsightsWorker] Fatal error — worker stopped');
        });

        startBillingEventsWorker().catch((err) => {
          app.log.error(err, '[BillingEventsWorker] Fatal error — worker stopped');
        });

        app.log.info('Redis Stream workers started: ai.categorization_requests, ai.insights_requests, billing.plan_updated');
  ```
  O `server.ts` fica fora da cobertura e não tem teste. A prova de que o worker sobe vem da Tarefa 3.13, passo 7 (`XINFO GROUPS`).

- [ ] **Passo 6: typecheck** (em `ai-service/`)
  ```powershell
  npm run typecheck
  ```
  Esperado: sem erros.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/workers/billing-events.worker.ts ai-service/src/workers/billing-events.worker.test.ts ai-service/src/server.ts
  git commit -m @'
  fix(ai-service): consome billing.plan_updated e invalida o cache de plano (bug 7)

  Sem o worker, o upgrade so valia nos insights depois do TTL de 300 s, ou por
  coincidencia quando o worker do core-finance apagava a mesma chave.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.4: Bug 7 — o gate dos insights públicos consulta o billing

**Files:**
- Create: `ai-service/src/modules/financial-insights/financial-insight.controller.test.ts`
- Modify: `ai-service/src/modules/financial-insights/financial-insight.controller.ts:1-4,34-49`
- Modify: `ai-service/src/test/integration/helpers/wiremock.ts` (helpers novos no fim do arquivo)
- Modify: `ai-service/src/test/integration/financial-insights.test.ts`

**Interfaces:**
- Consumes: `billingFeatureGateClient.hasFeatureAccess(userId, featureKey)` e `FEATURE_KEYS.AI_CATEGORIZATION`.
- Produces: `POST /ai-insights/generate` responde 402 `{ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' }` sem a feature, 503 `{ message: 'Não foi possível verificar o seu plano. Tente novamente.' }` se o billing falhar, e 200 com a lista quando a feature está liberada. O `planType` do JWT é ignorado. Nos testes de integração: `stubBillingFeaturesForUser(baseUrl, userId, featureKeys)` e `stubBillingFailureForUser(baseUrl, userId)`.

- [ ] **Passo 1: escrever o teste unitário que falha**, em `financial-insight.controller.test.ts`:
  ```ts
  jest.mock('../../lib/billing-service.client', () => ({
    billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
  }));

  jest.mock('../../lib/auth-service.client', () => ({
    getInternalUserConsent: jest.fn(),
  }));

  jest.mock('../../lib/core-finance-service.client', () => ({
    coreFinanceServiceClient: { getAnalyticsContext: jest.fn() },
  }));

  jest.mock('./financial-insight.service', () => ({
    financialInsightsService: { generate: jest.fn(), getRecent: jest.fn() },
  }));

  import { getInternalUserConsent } from '../../lib/auth-service.client';
  import { billingFeatureGateClient } from '../../lib/billing-service.client';
  import { coreFinanceServiceClient } from '../../lib/core-finance-service.client';
  import { generateInsightsForUserHandler } from './financial-insight.controller';
  import { financialInsightsService } from './financial-insight.service';

  const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
  const getConsent = getInternalUserConsent as jest.Mock;
  const getContext = coreFinanceServiceClient.getAnalyticsContext as jest.Mock;
  const generate = financialInsightsService.generate as jest.Mock;

  const USER_ID = '11111111-1111-4111-8111-111111111111';
  const CONTEXT = { summary: {}, subscriptions: [], budgets_variance: [], recent_transactions: [] };
  const GENERATED = [{ id: 'i1', userId: USER_ID, title: 'Dica', description: 'Revise', savingsAmount: 0, type: 'tip' }];

  function makeReply() {
    const reply: any = {};
    reply.status = jest.fn(() => reply);
    reply.send = jest.fn(() => reply);
    return reply;
  }

  function makePublicRequest(planType?: string) {
    return {
      user: { sub: USER_ID, token: 'jwt', planType },
      log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
    } as any;
  }

  describe('generateInsightsForUserHandler (POST /ai-insights/generate)', () => {
    beforeEach(() => {
      jest.resetAllMocks();
      getConsent.mockResolvedValue({ aiProcessing: true });
      getContext.mockResolvedValue(CONTEXT);
      generate.mockResolvedValue(GENERATED);
    });

    describe('gate de plano pelo billing (bug 7)', () => {
      it('responde 402 quando o billing nega ai_categorization, mesmo com planType PRO no token', async () => {
        hasFeatureAccess.mockResolvedValue(false);
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest('PRO'), reply);

        expect(hasFeatureAccess).toHaveBeenCalledWith(USER_ID, 'ai_categorization');
        expect(reply.status).toHaveBeenCalledWith(402);
        expect(reply.send).toHaveBeenCalledWith({ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' });
        expect(generate).not.toHaveBeenCalled();
      });

      it('gera insights quando o billing libera, mesmo com planType FREE no token (upgrade sem renovar o JWT)', async () => {
        hasFeatureAccess.mockResolvedValue(true);
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest('FREE'), reply);

        expect(getContext).toHaveBeenCalledWith(USER_ID);
        expect(generate).toHaveBeenCalledWith(USER_ID, CONTEXT);
        expect(reply.status).toHaveBeenCalledWith(200);
        expect(reply.send).toHaveBeenCalledWith(GENERATED);
      });

      it('responde 503 quando o billing falha (fail-closed)', async () => {
        hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 503'));
        const request = makePublicRequest();
        const reply = makeReply();

        await generateInsightsForUserHandler(request, reply);

        expect(reply.status).toHaveBeenCalledWith(503);
        expect(reply.send).toHaveBeenCalledWith({ message: 'Não foi possível verificar o seu plano. Tente novamente.' });
        expect(request.log.error).toHaveBeenCalled();
        expect(generate).not.toHaveBeenCalled();
      });
    });
  });
  ```

- [ ] **Passo 2: escrever os helpers e o teste de integração que falha.**
  - No fim de `helpers/wiremock.ts`, acrescentar:
  ```ts
  /**
   * Snapshot de features do billing só para `userId`. Prioridade 1 vence o stub
   * genérico (`urlPathPattern`, prioridade padrão 5) registrado em registerAiServiceStubs.
   */
  export async function stubBillingFeaturesForUser(
    baseUrl: string,
    userId: string,
    featureKeys: string[],
  ): Promise<void> {
    const planType = featureKeys.length > 0 ? 'PRO' : 'FREE';
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          userId,
          planType,
          effectivePlanType: planType,
          status: 'ACTIVE',
          features: featureKeys.map((featureKey) => ({ featureKey, limit: null })),
          generatedAt: new Date().toISOString(),
        },
      },
    });
  }

  export async function stubBillingFailureForUser(baseUrl: string, userId: string): Promise<void> {
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
      response: {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { message: 'Service Unavailable' },
      },
    });
  }
  ```
  - Em `financial-insights.test.ts`, trocar os imports do topo por:
  ```ts
  import { randomUUID } from 'node:crypto';
  import type { FastifyInstance } from 'fastify';
  import type { PrismaClient } from '@prisma/client';
  import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
  import { internalServiceHeader, bearerHeader, TEST_USER_ID } from './helpers/auth';
  import { stubBillingFailureForUser, stubBillingFeaturesForUser } from './helpers/wiremock';

  // Todos os serviços externos apontam para o mesmo WireMock (.env.integration).
  const BILLING = process.env.BILLING_SERVICE_URL!;
  ```
  - No fim do arquivo, acrescentar:
  ```ts
  describe('Jornada: gate de plano dos insights pelo billing (bug 7)', () => {
    it('responde 402 quando o billing não libera ai_categorization', async () => {
      const userId = randomUUID();
      await stubBillingFeaturesForUser(BILLING, userId, []);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(402);
      expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
    });

    it('gera insights quando o billing libera ai_categorization (o JWT não carrega planType)', async () => {
      const userId = randomUUID();
      await stubBillingFeaturesForUser(BILLING, userId, ['ai_categorization']);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(200);
      expect(await prisma.financialInsight.count({ where: { userId } })).toBeGreaterThanOrEqual(1);
    });

    it('responde 503 quando o billing está fora do ar', async () => {
      const userId = randomUUID();
      await stubBillingFailureForUser(BILLING, userId);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(503);
    });
  });
  ```

- [ ] **Passo 3: rodar o unitário e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  ```
  Esperado: FAIL nos 3 testes:
  - o 402 recebe `Expected: 402, Received: 200`, porque o token diz PRO;
  - o de "planType FREE" recebe `hasFeatureAccess` sem chamada e status 402;
  - o 503 recebe 200.

- [ ] **Passo 4: rodar a integração e ver falhar** (em `ai-service/`)
  ```powershell
  npm run test:integration -- financial-insights
  ```
  Esperado: FAIL em "responde 402" e em "responde 503" (`Expected: 402/503, Received: 200`). O `bearerHeader` não manda `planType`, então o código atual libera todo mundo. Os demais testes passam.

- [ ] **Passo 5: implementação mínima.** Em `financial-insight.controller.ts`:
  - trocar os imports (linhas 1-4) por:
  ```ts
  import type { FastifyReply, FastifyRequest } from 'fastify';
  import { billingFeatureGateClient } from '../../lib/billing-service.client';
  import { coreFinanceServiceClient } from '../../lib/core-finance-service.client';
  import { FEATURE_KEYS } from '../../lib/feature-keys';
  import type { GenerateFinancialInsightsRequest } from './financial-insight.schema';
  import { financialInsightsService } from './financial-insight.service';
  ```
  - trocar `generateInsightsForUserHandler` (linhas 34-49) por:
  ```ts
  export async function generateInsightsForUserHandler(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    // O plano vem do billing, não do JWT: o token só é renovado a cada 15 min e
    // continuaria dizendo FREE logo depois do upgrade (bug 7). Fail-closed: sem o
    // billing não há como saber se o usuário pode gastar IA.
    let hasAccess: boolean;
    try {
      hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION);
    } catch (err) {
      request.log.error({ err, userId }, 'Billing service unavailable — blocking AI insights');
      return reply.status(503).send({ message: 'Não foi possível verificar o seu plano. Tente novamente.' });
    }

    if (!hasAccess) {
      return reply.status(402).send({ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' });
    }

    try {
      const context = await coreFinanceServiceClient.getAnalyticsContext(userId);
      const insights = await financialInsightsService.generate(userId, context as unknown as Record<string, unknown>);
      return reply.status(200).send(insights);
    } catch (err) {
      request.log.error({ err, userId }, 'Failed to generate AI insights');
      return reply.status(500).send({ message: 'Erro ao gerar insights financeiros.' });
    }
  }
  ```

- [ ] **Passo 6: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  npm run test:integration -- financial-insights
  ```
  Esperado: PASS nos dois. Integração: 9 testes, todos verdes.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/modules/financial-insights/financial-insight.controller.ts ai-service/src/modules/financial-insights/financial-insight.controller.test.ts ai-service/src/test/integration/helpers/wiremock.ts ai-service/src/test/integration/financial-insights.test.ts
  git commit -m @'
  fix(ai-service): insights publicos consultam o plano no billing, nao no JWT (bug 7)

  POST /ai-insights/generate usa hasFeatureAccess(ai_categorization): 402 sem a
  feature, 503 se o billing falhar (fail-closed).

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.5: Bug 11 — validação item a item da resposta da IA

**Files:**
- Create: `ai-service/src/modules/financial-insights/financial-insight.errors.ts`
- Modify: `ai-service/src/modules/financial-insights/financial-insight.schema.ts:8-13`
- Modify: `ai-service/src/modules/financial-insights/financial-insight.service.ts` (arquivo inteiro)
- Test: `ai-service/src/modules/financial-insights/financial-insight.service.test.ts`

**Interfaces:**
- Consumes: `aiAdapter.generate(prompt, { format: 'json' })`.
- Produces:
  - `FINANCIAL_INSIGHT_TYPES = ['saving','alert','tip'] as const`;
  - `financialInsightItemSchema`, com `type` normalizado (valor desconhecido ou ausente vira `'tip'`);
  - `InvalidAiResponseError extends Error`, com `statusCode = 502`, `message = 'A IA devolveu uma resposta inválida. Tente novamente.'` e o campo `reason`;
  - `INVALID_AI_RESPONSE_MESSAGE`;
  - `FinancialInsightsService.generate` devolve de 1 a 4 itens, ou lança `InvalidAiResponseError` sem apagar os insights anteriores.

- [ ] **Passo 1: escrever os testes que falham.**
  - Em `financial-insight.service.test.ts`, acrescentar depois do import de `FinancialInsightsService`:
  ```ts
  import { InvalidAiResponseError } from './financial-insight.errors';
  ```
  - No fim do arquivo, acrescentar:
  ```ts
  describe('FinancialInsightsService — resposta da IA fora do contrato (bug 11)', () => {
    beforeEach(() => {
      jest.resetAllMocks();
      (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue([]);
    });

    function mockAiResponse(body: unknown) {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: typeof body === 'string' ? body : JSON.stringify(body),
        provider: 'gemini',
        durationMs: 100,
      });
    }

    function persistedItems() {
      return (prisma.financialInsight.createMany as jest.Mock).mock.calls[0][0].data;
    }

    it('o prompt lista os tipos permitidos', async () => {
      mockAiResponse([{ title: 'Dica', description: 'Revise seus gastos', type: 'tip' }]);

      await service.generate('user-1', {});

      const prompt = (aiAdapter.generate as jest.Mock).mock.calls[0][0] as string;
      expect(prompt).toContain('"saving"');
      expect(prompt).toContain('"alert"');
      expect(prompt).toContain('"tip"');
    });

    it('normaliza type desconhecido para tip em vez de rejeitar a resposta', async () => {
      mockAiResponse([{ title: 'Atencao', description: 'Gasto alto no mes', savingsAmount: 0, type: 'warning' }]);

      await service.generate('user-1', {});

      expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Atencao', type: 'tip' })]);
    });

    it('aceita type com caixa e espaços diferentes', async () => {
      mockAiResponse([{ title: 'Risco', description: 'Fatura acima da media', type: ' Alert ' }]);

      await service.generate('user-1', {});

      expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Risco', type: 'alert' })]);
    });

    it('descarta itens inválidos e mantém os válidos', async () => {
      mockAiResponse([
        { description: 'Sem titulo', type: 'tip' },
        { title: 'Valido', description: 'Guarde 10% do salario', savingsAmount: 10, type: 'saving' },
        { title: 'Negativo', description: 'Economia negativa', savingsAmount: -5, type: 'saving' },
      ]);

      await service.generate('user-1', {});

      expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Valido', type: 'saving', savingsAmount: 10 })]);
    });

    it('limita o resultado a 4 itens', async () => {
      mockAiResponse(Array.from({ length: 6 }, (_, i) => ({ title: `Dica ${i}`, description: 'Descricao', type: 'tip' })));

      await service.generate('user-1', {});

      expect(persistedItems()).toHaveLength(4);
      expect(persistedItems()[3]).toMatchObject({ title: 'Dica 3' });
    });

    it('lança InvalidAiResponseError quando nenhum item é válido e preserva os insights anteriores', async () => {
      mockAiResponse([{ title: '', description: '' }, { foo: 'bar' }]);

      const error = await service.generate('user-1', {}).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(InvalidAiResponseError);
      expect(error).toMatchObject({
        statusCode: 502,
        message: 'A IA devolveu uma resposta inválida. Tente novamente.',
      });
      expect(prisma.financialInsight.deleteMany).not.toHaveBeenCalled();
      expect(prisma.financialInsight.createMany).not.toHaveBeenCalled();
    });

    it.each([
      ['sem colchetes', 'não é JSON'],
      ['colchete sem fechamento', '[{"title":"x"'],
      ['JSON malformado', '[oops]'],
      ['conteúdo que não é array', ']1['],
      ['array vazio', '[]'],
    ])('lança InvalidAiResponseError: %s', async (_caso, text) => {
      mockAiResponse(text);

      await expect(service.generate('user-1', {})).rejects.toBeInstanceOf(InvalidAiResponseError);
      expect(prisma.financialInsight.deleteMany).not.toHaveBeenCalled();
    });
  });
  ```

- [ ] **Passo 2: rodar e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.service
  ```
  Esperado: FAIL do arquivo inteiro com `Cannot find module './financial-insight.errors'`.

- [ ] **Passo 3: criar o erro**, em `financial-insight.errors.ts`:
  ```ts
  export const INVALID_AI_RESPONSE_MESSAGE = 'A IA devolveu uma resposta inválida. Tente novamente.';

  /**
   * A IA respondeu fora do contrato: sem array JSON, com JSON malformado ou sem
   * nenhum item válido. `statusCode` 502 faz o error handler global de app.ts
   * responder Bad Gateway nas rotas internas; a rota pública traduz no controller.
   * `reason` fica só no log; nunca inclui o texto bruto da IA.
   */
  export class InvalidAiResponseError extends Error {
    readonly statusCode = 502;

    constructor(readonly reason: string) {
      super(INVALID_AI_RESPONSE_MESSAGE);
      this.name = 'InvalidAiResponseError';
    }
  }
  ```

- [ ] **Passo 4: rodar de novo e ver falhar pelo motivo certo**
  ```powershell
  npx jest financial-insight.service
  ```
  Esperado: FAIL nos casos novos:
  - prompt sem `"alert"`;
  - `ZodError` em "normaliza", "caixa", "descarta" e "limita";
  - `rejects.toBeInstanceOf(InvalidAiResponseError)` recebe `Error` ou `ZodError`.

  Os testes antigos continuam verdes.

- [ ] **Passo 5: implementação mínima no schema.** Em `financial-insight.schema.ts`, trocar as linhas 8-13 por:
  ```ts
  export const FINANCIAL_INSIGHT_TYPES = ['saving', 'alert', 'tip'] as const;

  // A IA às vezes inventa tipos ("warning", "info"). Tipo desconhecido ou ausente vira
  // 'tip' em vez de invalidar o item (bug 11).
  function normalizeInsightType(value: unknown): string {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return (FINANCIAL_INSIGHT_TYPES as readonly string[]).includes(normalized) ? normalized : 'tip';
  }

  export const financialInsightItemSchema = z.object({
    title: z.string().min(1).max(80),
    description: z.string().min(1).max(240),
    savingsAmount: z.number().min(0).default(0),
    type: z.preprocess(normalizeInsightType, z.enum(FINANCIAL_INSIGHT_TYPES)),
  });
  ```

- [ ] **Passo 6: implementação mínima no service.** Substituir `financial-insight.service.ts` inteiro por:
  ```ts
  import { aiAdapter } from '../../lib/ai-adapter';
  import { prisma } from '../../lib/prisma';
  import { InvalidAiResponseError } from './financial-insight.errors';
  import {
    FINANCIAL_INSIGHT_TYPES,
    financialInsightItemSchema,
    type FinancialInsightItem,
  } from './financial-insight.schema';

  const MAX_INSIGHTS = 4;
  const ALLOWED_TYPES = FINANCIAL_INSIGHT_TYPES.map((type) => `"${type}"`).join(', ');

  export class FinancialInsightsService {
    async generate(userId: string, context: Record<string, unknown>) {
      const prompt = `
        Atue como um Especialista em Financas Pessoais de alto nivel. Analise os seguintes dados do usuario:
        ${JSON.stringify(context, null, 2)}

        Com base nesses dados, gere de 2 a 4 insights financeiros curtos e impactantes para ajudar o usuario a melhorar sua vida financeira.
        O seu objetivo e ser didatico e pratico.

        Regras de cada item:
        - "title": texto curto, maximo 40 caracteres.
        - "description": explicacao do insight e dica pratica, maximo 140 caracteres.
        - "savingsAmount": numero maior ou igual a 0 (economia estimada em reais; use 0 se nao houver).
        - "type": exatamente um destes valores: ${ALLOWED_TYPES}.
          Use "saving" para economia possivel, "alert" para risco ou gasto fora do padrao e "tip" para dica geral.

        Retorne APENAS um JSON no formato de lista abaixo, sem texto adicional:
        [{
          "title": "Titulo curto",
          "description": "Explicacao do insight e dica pratica",
          "savingsAmount": 0,
          "type": "tip"
        }]
      `;

      const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });
      const { insights, discarded } = parseAiInsights(responseText);
      console.info(
        `[FinancialInsights] Gerado | provider=${provider} durationMs=${durationMs} userId=${userId} itens=${insights.length} descartados=${discarded}`,
      );

      await prisma.financialInsight.deleteMany({ where: { userId } });

      await prisma.financialInsight.createMany({
        data: insights.map((insight) => ({
          userId,
          title: insight.title,
          description: insight.description,
          savingsAmount: insight.savingsAmount,
          type: insight.type,
        })),
      });

      return prisma.financialInsight.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      });
    }

    async getRecent(userId: string) {
      return prisma.financialInsight.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      });
    }
  }

  /**
   * JSON de IA não é confiável: extrai o array, valida item a item e descarta o que
   * não cumpre o contrato. Só falha (InvalidAiResponseError) se não sobrar nenhum item.
   */
  function parseAiInsights(responseText: string): { insights: FinancialInsightItem[]; discarded: number } {
    const jsonContent = responseText.replace(/```json|```/g, '').trim();
    const jsonStart = jsonContent.indexOf('[');
    const jsonEnd = jsonContent.lastIndexOf(']');

    if (jsonStart === -1 || jsonEnd === -1) {
      throw new InvalidAiResponseError('resposta sem array JSON');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonContent.substring(jsonStart, jsonEnd + 1));
    } catch {
      throw new InvalidAiResponseError('array JSON malformado');
    }

    if (!Array.isArray(parsed)) {
      throw new InvalidAiResponseError('resposta não é um array');
    }

    const valid = parsed.flatMap((item) => {
      const result = financialInsightItemSchema.safeParse(item);
      return result.success ? [result.data] : [];
    });

    if (valid.length === 0) {
      throw new InvalidAiResponseError('nenhum item válido');
    }

    return { insights: valid.slice(0, MAX_INSIGHTS), discarded: parsed.length - valid.length };
  }

  export const financialInsightsService = new FinancialInsightsService();
  ```
  O marcador `Financas Pessoais` continua no prompt. É ele que o stub WireMock de integração (`helpers/wiremock.ts:104`) usa para reconhecer o prompt de insights.

- [ ] **Passo 7: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight
  ```
  Esperado: PASS em `financial-insight.service.test.ts` (5 testes antigos e 11 novos) e em `financial-insight.controller.test.ts`.

- [ ] **Passo 8: commit**
  ```powershell
  git add ai-service/src/modules/financial-insights/financial-insight.errors.ts ai-service/src/modules/financial-insights/financial-insight.schema.ts ai-service/src/modules/financial-insights/financial-insight.service.ts ai-service/src/modules/financial-insights/financial-insight.service.test.ts
  git commit -m @'
  fix(ai-service): valida insights da IA item a item e normaliza type (bug 11)

  - o prompt lista os tipos permitidos (saving, alert, tip)
  - type desconhecido vira tip; item invalido e descartado; maximo 4
  - nenhum item valido lanca InvalidAiResponseError (statusCode 502) e nao apaga
    os insights anteriores

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.6: Bug 11 — resposta 502 nas rotas de insights

**Files:**
- Modify: `ai-service/src/modules/financial-insights/financial-insight.controller.ts` (imports e bloco `catch` de `generateInsightsForUserHandler`)
- Test: `ai-service/src/modules/financial-insights/financial-insight.controller.test.ts`
- Modify: `ai-service/src/test/integration/helpers/wiremock.ts` (acrescentar `stubAiInsightsResponse`)
- Modify: `ai-service/src/test/integration/financial-insights.test.ts`

**Interfaces:**
- Consumes: `InvalidAiResponseError` e `INVALID_AI_RESPONSE_MESSAGE` da Tarefa 3.5.
- Produces:
  - `POST /ai-insights/generate` responde 502 `{ message: 'A IA devolveu uma resposta inválida. Tente novamente.' }`. Outros erros continuam 500.
  - `POST /internal/financial-insights` responde 502 com a mesma mensagem, pelo `statusCode` do erro no handler global.
  - Helper de teste: `stubAiInsightsResponse(baseUrl, marker, items)`.

- [ ] **Passo 1: escrever o teste unitário que falha.**
  - Em `financial-insight.controller.test.ts`, acrescentar ao bloco de imports:
  ```ts
  import { InvalidAiResponseError } from './financial-insight.errors';
  ```
  - Dentro de `describe('generateInsightsForUserHandler ...')`, depois do `describe` do bug 7, acrescentar:
  ```ts
    describe('resposta inválida da IA (bug 11)', () => {
      beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

      it('responde 502 com mensagem própria quando a IA devolve resposta fora do contrato', async () => {
        generate.mockRejectedValue(new InvalidAiResponseError('nenhum item válido'));
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(reply.status).toHaveBeenCalledWith(502);
        expect(reply.send).toHaveBeenCalledWith({ message: 'A IA devolveu uma resposta inválida. Tente novamente.' });
      });

      it('mantém 500 para outras falhas', async () => {
        generate.mockRejectedValue(new Error('Gemini e Ollama indisponíveis'));
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(reply.status).toHaveBeenCalledWith(500);
        expect(reply.send).toHaveBeenCalledWith({ message: 'Erro ao gerar insights financeiros.' });
      });
    });
  ```

- [ ] **Passo 2: escrever o helper e o teste de integração que falha.**
  - No fim de `helpers/wiremock.ts`:
  ```ts
  /**
   * Resposta da IA (ollama /api/generate) para prompts que contenham `marker`.
   * Mesma prioridade do stub padrão de insights; o WireMock desempata pelo mapping
   * mais recente, e o marcador único no `context` garante que só o teste dono o use.
   */
  export async function stubAiInsightsResponse(baseUrl: string, marker: string, items: unknown): Promise<void> {
    await postMapping(baseUrl, aiGenerateMapping(marker, JSON.stringify(items)));
  }
  ```
  - Em `financial-insights.test.ts`:
    - trocar o import de `./helpers/wiremock` por `import { stubAiInsightsResponse, stubBillingFailureForUser, stubBillingFeaturesForUser } from './helpers/wiremock';`;
    - acrescentar `const AI = process.env.OLLAMA_HOST!;` abaixo de `const BILLING`;
    - no fim do arquivo, acrescentar:
  ```ts
  describe('Jornada: resposta da IA fora do contrato (bug 11)', () => {
    it('normaliza type desconhecido para tip e responde 200', async () => {
      const marker = `bug11-normaliza-${randomUUID()}`;
      await stubAiInsightsResponse(AI, marker, [
        { title: 'Atencao', description: 'Gasto alto no mes.', savingsAmount: 0, type: 'warning' },
      ]);

      const res = await app.inject({
        method: 'POST',
        url: '/internal/financial-insights',
        headers: internalServiceHeader(),
        payload: { userId: TEST_USER_ID, context: { marker } },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().insights).toEqual([expect.objectContaining({ title: 'Atencao', type: 'tip' })]);
    });

    it('responde 502 quando nenhum item da IA é válido, sem gravar nada', async () => {
      const marker = `bug11-invalido-${randomUUID()}`;
      await stubAiInsightsResponse(AI, marker, [{ title: '', description: '' }, { foo: 'bar' }]);

      const res = await app.inject({
        method: 'POST',
        url: '/internal/financial-insights',
        headers: internalServiceHeader(),
        payload: { userId: TEST_USER_ID, context: { marker } },
      });

      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({ message: 'A IA devolveu uma resposta inválida. Tente novamente.' });
      expect(await prisma.financialInsight.count({ where: { userId: TEST_USER_ID } })).toBe(0);
    });
  });
  ```

- [ ] **Passo 3: rodar o unitário e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  ```
  Esperado: FAIL em "responde 502" (`Expected: 502, Received: 500`). O "mantém 500" já passa.

- [ ] **Passo 4: rodar a integração.** Aqui "falhar" é esperar pela resposta certa. (em `ai-service/`)
  ```powershell
  npm run test:integration -- financial-insights
  ```
  Esperado: PASS nos dois testes novos. O `statusCode` 502 da Tarefa 3.5 já é traduzido pelo error handler global na rota interna. Esses testes são a prova ponta a ponta do bug 11 na rota interna.

  Para confirmar que o teste pega a regressão, volte o service e o schema para a versão anterior à Tarefa 3.5. Os dois arquivos estão sem alterações pendentes, e o HEAD é o commit da 3.5.
  1. Na raiz do worktree, rodar `git checkout HEAD~1 -- ai-service/src/modules/financial-insights/financial-insight.service.ts ai-service/src/modules/financial-insights/financial-insight.schema.ts`.
  2. Rodar `npm run test:integration -- financial-insights` de novo. Esperado: FAIL nos dois testes novos com `Received: 400`, porque o `ZodError` vira 400 no handler global.
  3. Restaurar com `git checkout HEAD -- ai-service/src/modules/financial-insights/financial-insight.service.ts ai-service/src/modules/financial-insights/financial-insight.schema.ts` e conferir com `git status` que os dois arquivos não aparecem como modificados.

- [ ] **Passo 5: implementação mínima no controller.**
  - Acrescentar `import { InvalidAiResponseError } from './financial-insight.errors';` antes do import de `./financial-insight.schema`.
  - Trocar o `catch` de `generateInsightsForUserHandler` por:
  ```ts
    } catch (err) {
      if (err instanceof InvalidAiResponseError) {
        request.log.warn({ err, userId }, 'AI returned an invalid insights response');
        return reply.status(502).send({ message: err.message });
      }
      request.log.error({ err, userId }, 'Failed to generate AI insights');
      return reply.status(500).send({ message: 'Erro ao gerar insights financeiros.' });
    }
  ```

- [ ] **Passo 6: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight
  ```
  Esperado: PASS.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/modules/financial-insights/financial-insight.controller.ts ai-service/src/modules/financial-insights/financial-insight.controller.test.ts ai-service/src/test/integration/helpers/wiremock.ts ai-service/src/test/integration/financial-insights.test.ts
  git commit -m @'
  fix(ai-service): resposta invalida da IA vira 502 nos insights (bug 11)

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.7: Bug 9 — helper `enforceAiConsent`

**Files:**
- Create: `ai-service/src/lib/ai-consent.ts`
- Create: `ai-service/src/lib/ai-consent.test.ts`

**Interfaces:**
- Consumes: `getInternalUserConsent(userId): Promise<ConsentSnapshot | null>` (`src/lib/auth-service.client.ts:18-43`).
- Produces:
  - `enforceAiConsent(request: Pick<FastifyRequest, 'log'>, reply: FastifyReply, userId: string): Promise<boolean>`. Devolve `true` quando a requisição pode seguir; nos outros casos já respondeu 403 ou 503.
  - `AI_PROCESSING_DISABLED_RESPONSE = { message, code: 'AI_PROCESSING_DISABLED' }`.
  - `AI_CONSENT_UNAVAILABLE_RESPONSE = { message }`.

- [ ] **Passo 1: escrever o teste que falha**, em `ai-service/src/lib/ai-consent.test.ts`:
  ```ts
  jest.mock('./auth-service.client', () => ({
    getInternalUserConsent: jest.fn(),
  }));

  import { getInternalUserConsent } from './auth-service.client';
  import {
    AI_CONSENT_UNAVAILABLE_RESPONSE,
    AI_PROCESSING_DISABLED_RESPONSE,
    enforceAiConsent,
  } from './ai-consent';

  const getConsent = getInternalUserConsent as jest.Mock;

  function makeReply() {
    const reply: any = {};
    reply.status = jest.fn(() => reply);
    reply.send = jest.fn(() => reply);
    return reply;
  }

  function makeRequest() {
    return { log: { error: jest.fn() } } as any;
  }

  describe('enforceAiConsent', () => {
    beforeEach(() => jest.resetAllMocks());

    it('libera quando aiProcessing é true', async () => {
      getConsent.mockResolvedValue({ aiProcessing: true });
      const reply = makeReply();

      await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(true);

      expect(getConsent).toHaveBeenCalledWith('user-1');
      expect(reply.status).not.toHaveBeenCalled();
    });

    it('libera quando o usuário não tem registro de consentimento (null)', async () => {
      getConsent.mockResolvedValue(null);
      const reply = makeReply();

      await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(true);
      expect(reply.status).not.toHaveBeenCalled();
    });

    it('bloqueia com 403 AI_PROCESSING_DISABLED quando aiProcessing é false', async () => {
      getConsent.mockResolvedValue({ aiProcessing: false });
      const reply = makeReply();

      await expect(enforceAiConsent(makeRequest(), reply, 'user-1')).resolves.toBe(false);

      expect(reply.status).toHaveBeenCalledWith(403);
      expect(reply.send).toHaveBeenCalledWith(AI_PROCESSING_DISABLED_RESPONSE);
      expect(AI_PROCESSING_DISABLED_RESPONSE).toEqual({
        message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
    });

    it('bloqueia com 503 quando o auth-service falha (fail-closed)', async () => {
      getConsent.mockRejectedValue(new Error('Auth service consent lookup failed with status 500'));
      const request = makeRequest();
      const reply = makeReply();

      await expect(enforceAiConsent(request, reply, 'user-1')).resolves.toBe(false);

      expect(request.log.error).toHaveBeenCalled();
      expect(reply.status).toHaveBeenCalledWith(503);
      expect(reply.send).toHaveBeenCalledWith(AI_CONSENT_UNAVAILABLE_RESPONSE);
      expect(AI_CONSENT_UNAVAILABLE_RESPONSE).toEqual({
        message: 'Não foi possível verificar o consentimento. Tente novamente.',
      });
    });
  });
  ```

- [ ] **Passo 2: rodar e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest ai-consent
  ```
  Esperado: FAIL com `Cannot find module './ai-consent'`.

- [ ] **Passo 3: implementação mínima**, em `ai-service/src/lib/ai-consent.ts`:
  ```ts
  import type { FastifyReply, FastifyRequest } from 'fastify';
  import { getInternalUserConsent } from './auth-service.client';

  // Mesma mensagem e código do core-finance (invoice.controller.ts), que o front já trata.
  export const AI_PROCESSING_DISABLED_RESPONSE = {
    message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
    code: 'AI_PROCESSING_DISABLED',
  } as const;

  export const AI_CONSENT_UNAVAILABLE_RESPONSE = {
    message: 'Não foi possível verificar o consentimento. Tente novamente.',
  } as const;

  /**
   * Aplica o consentimento `aiProcessing` (LGPD) antes de mandar dados do usuário para a IA.
   * Regras iguais às de categorizeSyncHandler:
   * - consentimento inexistente (null, usuário sem registro) deixa passar;
   * - aiProcessing false responde 403;
   * - falha do auth-service responde 503 (fail-closed).
   * Devolve true quando a requisição pode seguir; caso contrário a resposta já foi enviada.
   */
  export async function enforceAiConsent(
    request: Pick<FastifyRequest, 'log'>,
    reply: FastifyReply,
    userId: string,
  ): Promise<boolean> {
    let consent: Awaited<ReturnType<typeof getInternalUserConsent>>;
    try {
      consent = await getInternalUserConsent(userId);
    } catch (err) {
      request.log.error({ err, userId }, 'Auth service unavailable — blocking AI processing');
      reply.status(503).send(AI_CONSENT_UNAVAILABLE_RESPONSE);
      return false;
    }

    if (consent && !consent.aiProcessing) {
      reply.status(403).send(AI_PROCESSING_DISABLED_RESPONSE);
      return false;
    }

    return true;
  }
  ```

- [ ] **Passo 4: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest ai-consent
  ```
  Esperado: PASS, 4 testes, com 100% de linhas e branches em `ai-consent.ts` (`npx jest ai-consent --coverage --collectCoverageFrom=src/lib/ai-consent.ts`).

- [ ] **Passo 5: commit**
  ```powershell
  git add ai-service/src/lib/ai-consent.ts ai-service/src/lib/ai-consent.test.ts
  git commit -m @'
  fix(ai-service): helper enforceAiConsent para o consentimento de IA (bug 9)

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.8: Bug 9 — consentimento no `POST /ai-insights/generate`

**Files:**
- Modify: `ai-service/src/modules/financial-insights/financial-insight.controller.ts` (`generateInsightsForUserHandler`)
- Test: `ai-service/src/modules/financial-insights/financial-insight.controller.test.ts`
- Modify: `ai-service/src/test/integration/helpers/wiremock.ts` (acrescentar `stubConsentForUser` e `stubConsentFailureForUser`)
- Modify: `ai-service/src/test/integration/financial-insights.test.ts`

**Interfaces:**
- Consumes: `enforceAiConsent` (Tarefa 3.7).
- Produces:
  - A ordem no handler público: gate de plano (402/503), depois consentimento (403/503), depois a IA.
  - Helpers de teste: `stubConsentForUser(baseUrl, userId, aiProcessing)` e `stubConsentFailureForUser(baseUrl, userId)`.

- [ ] **Passo 1: escrever o teste unitário que falha.** Dentro de `describe('generateInsightsForUserHandler ...')`, acrescentar:
  ```ts
    describe('consentimento de IA (bug 9)', () => {
      beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

      it('responde 403 AI_PROCESSING_DISABLED quando aiProcessing é false', async () => {
        getConsent.mockResolvedValue({ aiProcessing: false });
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(getConsent).toHaveBeenCalledWith(USER_ID);
        expect(reply.status).toHaveBeenCalledWith(403);
        expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
        expect(getContext).not.toHaveBeenCalled();
        expect(generate).not.toHaveBeenCalled();
      });

      it('responde 503 quando o auth-service falha', async () => {
        getConsent.mockRejectedValue(new Error('auth down'));
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(reply.status).toHaveBeenCalledWith(503);
        expect(generate).not.toHaveBeenCalled();
      });

      it('segue quando o usuário não tem registro de consentimento (null)', async () => {
        getConsent.mockResolvedValue(null);
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(reply.status).toHaveBeenCalledWith(200);
      });

      it('checa o plano antes do consentimento (FREE sem consentimento recebe 402)', async () => {
        hasFeatureAccess.mockResolvedValue(false);
        getConsent.mockResolvedValue({ aiProcessing: false });
        const reply = makeReply();

        await generateInsightsForUserHandler(makePublicRequest(), reply);

        expect(reply.status).toHaveBeenCalledWith(402);
        expect(getConsent).not.toHaveBeenCalled();
      });
    });
  ```

- [ ] **Passo 2: escrever os helpers e o teste de integração que falha.**
  - No fim de `helpers/wiremock.ts`:
  ```ts
  /** Consentimento só para `userId`; prioridade 1 vence o stub genérico (aiProcessing=true). */
  export async function stubConsentForUser(baseUrl: string, userId: string, aiProcessing: boolean): Promise<void> {
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/users/${userId}/consent` },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          userId,
          consents: {
            cookiesFunctional: true,
            cookiesAnalytics: false,
            marketingEmails: false,
            aiProcessing,
            updatedAt: new Date().toISOString(),
          },
        },
      },
    });
  }

  export async function stubConsentFailureForUser(baseUrl: string, userId: string): Promise<void> {
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/users/${userId}/consent` },
      response: {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { message: 'Service Unavailable' },
      },
    });
  }
  ```
  - Em `financial-insights.test.ts`:
    - trocar o import de `./helpers/wiremock` por:
  ```ts
  import {
    stubAiInsightsResponse,
    stubBillingFailureForUser,
    stubBillingFeaturesForUser,
    stubConsentFailureForUser,
    stubConsentForUser,
  } from './helpers/wiremock';
  ```
    - acrescentar `const AUTH = process.env.AUTH_SERVICE_URL!;` abaixo de `const AI`;
    - no fim do arquivo, acrescentar:
  ```ts
  describe('Jornada: consentimento de IA nos insights públicos (bug 9)', () => {
    it('responde 403 AI_PROCESSING_DISABLED quando o usuário não consentiu', async () => {
      const userId = randomUUID();
      await stubConsentForUser(AUTH, userId, false);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
      expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
    });

    it('responde 503 quando o auth-service falha', async () => {
      const userId = randomUUID();
      await stubConsentFailureForUser(AUTH, userId);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(503);
    });

    it('plano sem a feature responde 402 antes de olhar o consentimento', async () => {
      const userId = randomUUID();
      await stubBillingFeaturesForUser(BILLING, userId, []);
      await stubConsentForUser(AUTH, userId, false);

      const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

      expect(res.statusCode).toBe(402);
    });
  });
  ```

- [ ] **Passo 3: rodar o unitário e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  ```
  Esperado: FAIL em "responde 403" e "responde 503" (`Received: 200`). Os testes do `null` e da ordem já passam.

- [ ] **Passo 4: rodar a integração e ver falhar** (em `ai-service/`)
  ```powershell
  npm run test:integration -- financial-insights
  ```
  Esperado: FAIL em "responde 403" e "responde 503" (`Received: 200`).

- [ ] **Passo 5: implementação mínima.** Em `financial-insight.controller.ts`:
  - acrescentar `import { enforceAiConsent } from '../../lib/ai-consent';` como primeiro import de `../../lib/`;
  - em `generateInsightsForUserHandler`, logo depois do bloco `if (!hasAccess) { ... }`, acrescentar:
  ```ts
    // LGPD: sem consentimento aiProcessing nenhum dado do usuário vai para a IA (bug 9).
    if (!(await enforceAiConsent(request, reply, userId))) {
      return reply;
    }
  ```

- [ ] **Passo 6: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  npm run test:integration -- financial-insights
  ```
  Esperado: PASS nos dois.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/modules/financial-insights/financial-insight.controller.ts ai-service/src/modules/financial-insights/financial-insight.controller.test.ts ai-service/src/test/integration/helpers/wiremock.ts ai-service/src/test/integration/financial-insights.test.ts
  git commit -m @'
  fix(ai-service): insights publicos exigem consentimento de IA (bug 9)

  Depois do gate de plano: aiProcessing false -> 403 AI_PROCESSING_DISABLED,
  falha do auth -> 503.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.9: Bug 9 — validação e consentimento no `POST /internal/financial-insights`

**Files:**
- Modify: `ai-service/src/modules/financial-insights/financial-insight.controller.ts:8-15` e o import do schema
- Test: `ai-service/src/modules/financial-insights/financial-insight.controller.test.ts`
- Modify: `ai-service/src/test/integration/financial-insights.test.ts`

**Interfaces:**
- Consumes: `generateFinancialInsightsRequestSchema` (`financial-insight.schema.ts:3-6`, que hoje não está ligado à rota) e `enforceAiConsent`.
- Produces: `POST /internal/financial-insights` responde:
  - 400 `{ message: 'Validation Error', errors }` sem `userId` UUID;
  - 403 ou 503 pelo consentimento;
  - 200 `{ insights }`.

  A validação fica no handler, e não no `schema.body` da rota. Assim o `verifyServiceToken` (preHandler) continua rodando antes, e uma chamada sem token recebe 401, nunca 400.

  > **Por que validar:** hoje um corpo sem `userId` chega a `financialInsightsService.generate(undefined, ...)`. Esse método roda `prisma.financialInsight.deleteMany({ where: { userId: undefined } })`, que apaga os insights de **todos** os usuários. E a checagem de consentimento com `userId` indefinido cairia no 404 do auth, que devolve `null` e deixa passar.

- [ ] **Passo 1: escrever o teste unitário que falha.**
  - Em `financial-insight.controller.test.ts`, trocar o import do controller por:
  ```ts
  import { generateFinancialInsightsHandler, generateInsightsForUserHandler } from './financial-insight.controller';
  ```
  - No fim do arquivo:
  ```ts
  function makeInternalRequest(body: unknown) {
    return { body, log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } } as any;
  }

  describe('generateFinancialInsightsHandler (POST /internal/financial-insights)', () => {
    beforeEach(() => {
      jest.resetAllMocks();
      getConsent.mockResolvedValue({ aiProcessing: true });
      generate.mockResolvedValue(GENERATED);
    });

    it('responde 400 sem userId e não chama a IA', async () => {
      const reply = makeReply();

      await generateFinancialInsightsHandler(makeInternalRequest({ context: {} }), reply);

      expect(reply.status).toHaveBeenCalledWith(400);
      expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
      expect(getConsent).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it('responde 403 quando aiProcessing é false (bug 9)', async () => {
      getConsent.mockResolvedValue({ aiProcessing: false });
      const reply = makeReply();

      await generateFinancialInsightsHandler(makeInternalRequest({ userId: USER_ID, context: {} }), reply);

      expect(reply.status).toHaveBeenCalledWith(403);
      expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
      expect(generate).not.toHaveBeenCalled();
    });

    it('responde 503 quando o auth-service falha (bug 9)', async () => {
      getConsent.mockRejectedValue(new Error('auth down'));
      const reply = makeReply();

      await generateFinancialInsightsHandler(makeInternalRequest({ userId: USER_ID, context: {} }), reply);

      expect(reply.status).toHaveBeenCalledWith(503);
      expect(generate).not.toHaveBeenCalled();
    });

    it('gera e devolve { insights } com consentimento', async () => {
      const reply = makeReply();

      await generateFinancialInsightsHandler(
        makeInternalRequest({ userId: USER_ID, context: { summary: { totalIncome: 5000 } } }),
        reply,
      );

      expect(getConsent).toHaveBeenCalledWith(USER_ID);
      expect(generate).toHaveBeenCalledWith(USER_ID, { summary: { totalIncome: 5000 } });
      expect(reply.status).toHaveBeenCalledWith(200);
      expect(reply.send).toHaveBeenCalledWith({ insights: GENERATED });
    });
  });
  ```

- [ ] **Passo 2: escrever o teste de integração que falha.** No fim de `financial-insights.test.ts`:
  ```ts
  describe('Jornada: insights internos exigem userId e consentimento (bug 9)', () => {
    it('responde 400 sem userId', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/internal/financial-insights',
        headers: internalServiceHeader(),
        payload: { context: {} },
      });

      expect(res.statusCode).toBe(400);
    });

    it('responde 403 quando o usuário não consentiu', async () => {
      const userId = randomUUID();
      await stubConsentForUser(AUTH, userId, false);

      const res = await app.inject({
        method: 'POST',
        url: '/internal/financial-insights',
        headers: internalServiceHeader(),
        payload: { userId, context: {} },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
      expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
    });
  });
  ```

- [ ] **Passo 3: rodar o unitário e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight.controller
  ```
  Esperado: FAIL em "400", "403" e "503", todos com `Received: 200`. Em "gera e devolve", `getConsent` não foi chamado.

- [ ] **Passo 4: rodar a integração e ver falhar** (em `ai-service/`)
  ```powershell
  npm run test:integration -- financial-insights
  ```
  Esperado: FAIL em "400" (`Received: 500`, erro de validação do Prisma com `userId` indefinido) e em "403" (`Received: 200`).

- [ ] **Passo 5: implementação mínima.** Em `financial-insight.controller.ts`:
  - trocar `import type { GenerateFinancialInsightsRequest } from './financial-insight.schema';` por:
  ```ts
  import {
    generateFinancialInsightsRequestSchema,
    type GenerateFinancialInsightsRequest,
  } from './financial-insight.schema';
  ```
  - trocar `generateFinancialInsightsHandler` (linhas 8-15) por:
  ```ts
  export async function generateFinancialInsightsHandler(
    request: FastifyRequest<{ Body: GenerateFinancialInsightsRequest }>,
    reply: FastifyReply,
  ) {
    // Validado aqui, e não no schema da rota, para o verifyServiceToken responder 401 antes.
    const parsed = generateFinancialInsightsRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
    }

    const { userId, context } = parsed.data;
    if (!(await enforceAiConsent(request, reply, userId))) {
      return reply;
    }

    const insights = await financialInsightsService.generate(userId, context);
    return reply.status(200).send({ insights });
  }
  ```

- [ ] **Passo 6: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest financial-insight
  npm run test:integration -- financial-insights
  ```
  Esperado: PASS. O teste antigo "rejeita sem service token (401)" continua verde.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/modules/financial-insights/financial-insight.controller.ts ai-service/src/modules/financial-insights/financial-insight.controller.test.ts ai-service/src/test/integration/financial-insights.test.ts
  git commit -m @'
  fix(ai-service): POST /internal/financial-insights valida userId e exige consentimento (bug 9)

  Sem userId o service apagava os insights de todos os usuarios (deleteMany com
  userId indefinido).

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.10: Bug 9 — o core-finance manda `userId` no `/internal/extract` (toca core-finance-service)

O body de `AiServiceClient.extractTransactions` hoje é só `{ text }` (`core-finance-service/src/lib/ai-service.client.ts:91-117`). Sem o `userId`, o ai-service não tem como checar o consentimento. Esta tarefa vem **antes** da 3.11: o `userId` a mais é ignorado pelo ai-service atual, então o core-finance pode subir primeiro sem quebrar nada. No deploy, a ordem é core-finance e depois ai-service.

**Files:**
- Modify: `core-finance-service/src/lib/ai-service.client.ts:91-100`
- Test: `core-finance-service/src/lib/ai-service.client.test.ts` (linhas 111, 121, 132, 137-149, 245)
- Modify: `core-finance-service/src/modules/transactions/transaction.service.ts` (a chamada `aiServiceClient.extractTransactions(text)` no fallback de IA de `processUpload`, hoje na linha 523)
- Test: `core-finance-service/src/modules/transactions/transaction.service.test.ts` (toda asserção `expect(aiExtract).toHaveBeenCalledWith(...)`, hoje na linha 451)

**Interfaces:**
- Consumes: o `userId` que `processUpload(userId, ...)` já recebe.
- Produces: `AiServiceClient.extractTransactions(userId: string, text: string): Promise<AiExtractedTransaction[]>`, que envia o body `{ userId, text }`.

- [ ] **Passo 1: escrever os testes que falham.** Em `core-finance-service/src/lib/ai-service.client.test.ts`:
  - linha 111: `await client.extractTransactions('user-1', 'Extrato do mês...');`
  - linha 121: `await client.extractTransactions('user-1', 'texto qualquer');`
  - linha 132: `await client.extractTransactions('user-1', 'texto qualquer');`
  - linha 245: `expect(await client.extractTransactions('user-1', 't')).toEqual([]);`
  - trocar o teste das linhas 137-149 por:
  ```ts
      it('envia userId e text no body com x-service-token', async () => {
        (global.fetch as jest.Mock).mockResolvedValue({
          ok: true,
          json: async () => ({ transactions: [] }),
        });

        await client.extractTransactions('user-42', 'meu extrato');

        const [, options] = (global.fetch as jest.Mock).mock.calls[0];
        expect(JSON.parse(options.body)).toEqual({ userId: 'user-42', text: 'meu extrato' });
        expect(options.headers['x-service-token']).toBe('signed-internal-token');
        expect(options.headers['x-correlation-id']).toBe('cid-ai');
      });
  ```
  - Em `transaction.service.test.ts`, em cada `expect(aiExtract).toHaveBeenCalledWith(<texto>)`, acrescentar `'user-1'` como primeiro argumento. Hoje há uma: `expect(aiExtract).toHaveBeenCalledWith('user-1', 'texto extraido');`. Se a Fase 2 criou outra no caso do fallback com valor negativo, ela também recebe o `'user-1'`.

- [ ] **Passo 2: rodar e ver falhar** (em `core-finance-service/`)
  ```powershell
  npx jest ai-service.client transaction.service
  ```
  Esperado: FAIL.
  - `ai-service.client.test.ts` falha em `TS2554: Expected 1 arguments, but got 2`.
  - `transaction.service.test.ts` falha com `Expected: "user-1", "texto extraido"` / `Received: "texto extraido"`.

- [ ] **Passo 3: implementação mínima.**
  - Em `ai-service.client.ts`:
    - trocar a assinatura por `async extractTransactions(userId: string, text: string): Promise<AiExtractedTransaction[]> {`;
    - trocar o body por `body: JSON.stringify({ userId, text }),`.
  - Em `transaction.service.ts` (`processUpload`), trocar `aiServiceClient.extractTransactions(text)` por `aiServiceClient.extractTransactions(userId, text)`.
  - Depois, em `core-finance-service/`, `Get-ChildItem src -Recurse -Filter *.ts | Select-String 'extractTransactions\('` não pode listar nenhuma chamada com um argumento só.

- [ ] **Passo 4: rodar e ver passar** (em `core-finance-service/`)
  ```powershell
  npx jest ai-service.client transaction.service
  npm run typecheck
  ```
  Esperado: PASS e `tsc` sem erros.

- [ ] **Passo 5: commit**
  ```powershell
  git add core-finance-service/src/lib/ai-service.client.ts core-finance-service/src/lib/ai-service.client.test.ts core-finance-service/src/modules/transactions/transaction.service.ts core-finance-service/src/modules/transactions/transaction.service.test.ts
  git commit -m @'
  fix(core-finance-service): envia userId no /internal/extract do ai-service (bug 9)

  O ai-service passa a checar o consentimento de IA na extracao. O campo a mais e
  ignorado pela versao atual do ai-service; no deploy, core-finance vai antes.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.11: Bug 9 — `POST /internal/extract` exige `userId` e consentimento

**Files:**
- Modify: `ai-service/src/modules/categorization/categorization.schema.ts:45-47`
- Modify: `ai-service/src/modules/categorization/categorization.controller.ts:1-5,66-77`
- Create: `ai-service/src/modules/categorization/categorization.controller.test.ts`
- Modify: `ai-service/src/test/integration/categorization.test.ts`

**Interfaces:**
- Consumes: `enforceAiConsent` e o body `{ userId, text }` da Tarefa 3.10.
- Produces: `extractRequestSchema = z.object({ userId: z.string().uuid(), text: z.string().min(1) })`. `POST /internal/extract` responde:
  - 400 sem `userId` UUID ou sem `text`;
  - 403 ou 503 pelo consentimento;
  - 200 `{ transactions }`.

- [ ] **Passo 1: escrever o teste unitário que falha**, em `categorization.controller.test.ts`:
  ```ts
  jest.mock('../../lib/billing-service.client', () => ({
    billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
  }));

  jest.mock('../../lib/auth-service.client', () => ({
    getInternalUserConsent: jest.fn(),
  }));

  jest.mock('./categorization.service', () => ({
    categorizationService: {
      extractTransactionsFromText: jest.fn(),
      categorizeTransactionsBatch: jest.fn(),
    },
  }));

  import { getInternalUserConsent } from '../../lib/auth-service.client';
  import { extractTransactionsHandler } from './categorization.controller';
  import { categorizationService } from './categorization.service';

  const getConsent = getInternalUserConsent as jest.Mock;
  const extract = categorizationService.extractTransactionsFromText as jest.Mock;

  const USER_ID = '11111111-1111-4111-8111-111111111111';
  const EXTRACTED = [{ description: 'PADARIA PAORAO', amount: -25.5, date: '2026-05-10' }];

  function makeReply() {
    const reply: any = {};
    reply.status = jest.fn(() => reply);
    reply.send = jest.fn(() => reply);
    return reply;
  }

  function makeRequest(body: unknown) {
    return { body, log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } } as any;
  }

  describe('extractTransactionsHandler (POST /internal/extract)', () => {
    beforeEach(() => {
      jest.resetAllMocks();
      getConsent.mockResolvedValue({ aiProcessing: true });
      extract.mockResolvedValue(EXTRACTED);
    });

    it('responde 400 sem userId e não chama a IA', async () => {
      const reply = makeReply();

      await extractTransactionsHandler(makeRequest({ text: 'Extrato: PADARIA PAORAO 25,50' }), reply);

      expect(reply.status).toHaveBeenCalledWith(400);
      expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
      expect(getConsent).not.toHaveBeenCalled();
      expect(extract).not.toHaveBeenCalled();
    });

    it('responde 403 AI_PROCESSING_DISABLED quando aiProcessing é false (bug 9)', async () => {
      getConsent.mockResolvedValue({ aiProcessing: false });
      const reply = makeReply();

      await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato' }), reply);

      expect(reply.status).toHaveBeenCalledWith(403);
      expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' }));
      expect(extract).not.toHaveBeenCalled();
    });

    it('responde 503 quando o auth-service falha (bug 9)', async () => {
      getConsent.mockRejectedValue(new Error('auth down'));
      const reply = makeReply();

      await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato' }), reply);

      expect(reply.status).toHaveBeenCalledWith(503);
      expect(extract).not.toHaveBeenCalled();
    });

    it('extrai as transações quando há consentimento', async () => {
      const reply = makeReply();

      await extractTransactionsHandler(makeRequest({ userId: USER_ID, text: 'Extrato: PADARIA PAORAO 25,50' }), reply);

      expect(getConsent).toHaveBeenCalledWith(USER_ID);
      expect(extract).toHaveBeenCalledWith('Extrato: PADARIA PAORAO 25,50');
      expect(reply.status).toHaveBeenCalledWith(200);
      expect(reply.send).toHaveBeenCalledWith({ transactions: EXTRACTED });
    });
  });
  ```

- [ ] **Passo 2: escrever o teste de integração que falha.** Em `src/test/integration/categorization.test.ts`:
  - trocar os imports do topo por:
  ```ts
  import { randomUUID } from 'node:crypto';
  import type { FastifyInstance } from 'fastify';
  import type { PrismaClient } from '@prisma/client';
  import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
  import { internalServiceHeader, sampleCategories, TEST_USER_ID } from './helpers/auth';
  import { stubConsentForUser } from './helpers/wiremock';

  const AUTH = process.env.AUTH_SERVICE_URL!;
  ```
  - no teste "extrai transações de texto livre" (linha 67), trocar o payload por `payload: { userId: TEST_USER_ID, text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },`;
  - dentro de `describe('Jornada: extração de transações de texto (IA stubada)')`, depois do teste existente:
  ```ts
    it('responde 400 sem userId', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/internal/extract',
        headers: internalServiceHeader(),
        payload: { text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('responde 403 quando o usuário não consentiu o processamento por IA (bug 9)', async () => {
      const userId = randomUUID();
      await stubConsentForUser(AUTH, userId, false);

      const res = await app.inject({
        method: 'POST',
        url: '/internal/extract',
        headers: internalServiceHeader(),
        payload: { userId, text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
    });
  ```

- [ ] **Passo 3: rodar o unitário e ver falhar** (em `ai-service/`)
  ```powershell
  npx jest categorization.controller
  ```
  Esperado: FAIL.
  - "400", "403" e "503" recebem 200.
  - Em "extrai", `getConsent` não foi chamado.

- [ ] **Passo 4: rodar a integração e ver falhar** (em `ai-service/`)
  ```powershell
  npm run test:integration -- categorization
  ```
  Esperado: FAIL em "responde 400" e em "responde 403" (`Received: 200`).

- [ ] **Passo 5: implementação mínima.**
  - Em `categorization.schema.ts`, trocar as linhas 45-47 por:
  ```ts
  export const extractRequestSchema = z.object({
    userId: z.string().uuid(),
    text: z.string().min(1),
  });
  ```
  - Em `categorization.controller.ts`, trocar os imports (linhas 1-5) por:
  ```ts
  import type { FastifyReply, FastifyRequest } from 'fastify';
  import { enforceAiConsent } from '../../lib/ai-consent';
  import { getInternalUserConsent } from '../../lib/auth-service.client';
  import { billingFeatureGateClient } from '../../lib/billing-service.client';
  import { FEATURE_KEYS } from '../../lib/feature-keys';
  import { categorizationService } from './categorization.service';
  import { extractRequestSchema, type CategorizeSyncRequest, type ExtractRequest } from './categorization.schema';
  ```
  - trocar `extractTransactionsHandler` (linhas 66-77) por:
  ```ts
  /**
   * POST /internal/extract
   * Extrai transações de texto livre usando IA. Exige o consentimento aiProcessing do
   * dono do texto (bug 9); o core-finance manda o userId desde a correção do bug 9.
   */
  export async function extractTransactionsHandler(
    request: FastifyRequest<{ Body: ExtractRequest }>,
    reply: FastifyReply,
  ) {
    // Validado aqui, e não no schema da rota, para o verifyServiceToken responder 401 antes.
    const parsed = extractRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
    }

    const { userId, text } = parsed.data;
    if (!(await enforceAiConsent(request, reply, userId))) {
      return reply;
    }

    const transactions = await categorizationService.extractTransactionsFromText(text);
    return reply.status(200).send({ transactions });
  }
  ```
  O `categorizeSyncHandler` continua com a própria checagem de consentimento (linhas 29-38). O plano não pede para mudar a resposta dele.

- [ ] **Passo 6: rodar e ver passar** (em `ai-service/`)
  ```powershell
  npx jest categorization
  npm run test:integration -- categorization
  npm run typecheck
  ```
  Esperado: tudo PASS e `tsc` sem erros.

- [ ] **Passo 7: commit**
  ```powershell
  git add ai-service/src/modules/categorization/categorization.schema.ts ai-service/src/modules/categorization/categorization.controller.ts ai-service/src/modules/categorization/categorization.controller.test.ts ai-service/src/test/integration/categorization.test.ts
  git commit -m @'
  fix(ai-service): POST /internal/extract exige userId e consentimento de IA (bug 9)

  Depende do core-finance mandando userId (commit anterior); no deploy, o
  core-finance sobe primeiro.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.12: E2E — os testes de insights dão consentimento antes de gerar (antecipado da Fase 6)

**Files:**
- Modify: `e2e/src/tests/importacao-ia.spec.ts:109-139`

**Interfaces:**
- Consumes: o helper `consentirIa(s)` que já existe no spec (linhas 17-19).
- Produces: os testes "insights de IA" e "insights logo apos o upgrade, sem renovar o token (bug 7)" continuam válidos com o bug 9 corrigido. O `tag: '@bug'` e o "(bug 7)" do título ficam para a Fase 6.

- [ ] **Passo 1: ajustar os dois testes.**
  - Em `test('insights de IA', ...)`, logo depois de `await ativarTrialPro(s);`, acrescentar:
  ```ts
    await consentirIa(s);
  ```
  - Em `test('insights logo apos o upgrade, sem renovar o token (bug 7)', ...)`, logo depois de `await ativarTrialPro(s, { renovarToken: false });`, acrescentar:
  ```ts
    await consentirIa(s);
  ```

- [ ] **Passo 2: typecheck do pacote E2E** (em `e2e/`)
  ```powershell
  npm run typecheck
  ```
  Esperado: sem erros. A prova ao vivo vem na Tarefa 3.13.

- [ ] **Passo 3: commit**
  ```powershell
  git add e2e/src/tests/importacao-ia.spec.ts
  git commit -m @'
  test(e2e): insights de IA dao consentimento antes de gerar (bug 9)

  Com o consentimento exigido pelo ai-service, os dois testes de insights
  precisam do aiProcessing=true, que nasce false no cadastro.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

### Tarefa 3.13: Verificação final da Fase 3

**Files:** nenhum, salvo correções que a verificação revelar. Cada correção vira um commit `fix(ai-service): ...` com teste.

**Interfaces:**
- Consumes: todas as tarefas anteriores e os containers das Fases 1 e 2 no ar.
- Produces: a evidência de que a fase está pronta.

- [ ] **Passo 1: suíte unitária e cobertura do ai-service** (em `ai-service/`)
  ```powershell
  npm test
  npm run test:coverage
  ```
  Esperado:
  - tudo verde;
  - na tabela "All files", `Stmts ≥ 90`, `Branch ≥ 80`, `Funcs ≥ 90` e `Lines ≥ 90`, que são os limites de `jest.config.js`;
  - `src/lib/ai-consent.ts`, `src/lib/feature-keys.ts`, `financial-insight.errors.ts` e `financial-insight.service.ts` com 100% de linhas.

  Se o limite global quebrar, cubra o arquivo apontado. Não baixe o limite.

- [ ] **Passo 2: tipos e lint**
  ```powershell
  npm --prefix ai-service run typecheck
  npm --prefix core-finance-service run typecheck
  npm run lint
  ```
  O `npm run lint` roda na raiz do worktree. Esperado: sem erros.

- [ ] **Passo 3: integração do ai-service** (em `ai-service/`)
  ```powershell
  npm run test:integration
  ```
  Esperado: PASS em todos os arquivos:
  - `financial-insights.test.ts`, com 6 testes antigos e 10 novos (3 do bug 7, 2 do bug 11 e 5 do bug 9);
  - `categorization.test.ts`, com 3 antigos e 2 novos;
  - `redis-streams-workers.test.ts`.

- [ ] **Passo 4: cobertura e integração do core-finance** (em `core-finance-service/`, que foi tocado na Tarefa 3.10)
  ```powershell
  npm run test:coverage
  npm run test:integration
  ```
  Esperado: verde, com os limites do `jest.config.js` do core-finance respeitados.

- [ ] **Passo 5: pré-requisitos do stack ao vivo** (raiz do worktree)
  - A infra está no ar: `podman compose -f docker/docker-compose.yml up -d`.
  - O auth, o billing e o notification estão no ar com as imagens das fases anteriores.
  - Os `.env` da Tarefa 3.0, passo 2, existem.

- [ ] **Passo 6: recriar os containers do core-finance e do ai-service** (raiz do worktree, PowerShell)
  ```powershell
  $env:E2E_NODE_ENV='integration-test'
  podman compose -f core-finance-service/docker-compose.yml up -d --build --force-recreate
  podman compose -f ai-service/docker-compose.yml up -d --build --force-recreate
  podman exec core-finance-service printenv NODE_ENV
  $ai = podman ps --filter name=ai-service --format "{{.Names}}"
  podman exec $ai printenv NODE_ENV
  ```
  O compose do ai-service não define `container_name`, por isso o nome vem do `podman ps`.

  Esperado: as duas imagens reconstruídas e os dois `printenv` imprimindo `integration-test`.

  Se o `--build` falhar em `npm ci` com `EAI_AGAIN`, repita o comando. O motivo é a oscilação de DNS da máquina do Podman descrita no `e2e/README.md` (Pré-requisitos, passo 5).

- [ ] **Passo 7: confirmar que o worker novo entrou no grupo**
  ```powershell
  podman exec financas-redis redis-cli XINFO GROUPS billing.plan_updated
  ```
  Esperado: a lista inclui `ai-service-billing-events`, ao lado do `core-finance-billing-events` e dos demais.

  Se o grupo não aparecer, veja os logs: `podman logs $ai | Select-String 'billing'`.

- [ ] **Passo 8: E2E — insights repetidos 5 vezes (prova do bug 11) e o bug 7** (em `e2e/`, PowerShell)
  ```powershell
  $env:E2E_SEM_PAGAMENTO='1'
  npx playwright test importacao-ia.spec.ts -g "insights de IA" --repeat-each 5
  npx playwright test importacao-ia.spec.ts
  ```
  Esperado:
  - Primeiro comando: 5 de 5 passam. Cada execução gera de 1 a 4 insights, todos com `type` em `saving|alert|tip`, e sem 500.
  - Segundo comando: os 5 testes do arquivo passam, entre eles "insights logo apos o upgrade, sem renovar o token (bug 7)", "upload direto grava despesas como despesa", da Fase 2, e "importacao de extrato pelo fluxo do app".

  Um 502 esporádico com a mensagem "A IA devolveu uma resposta inválida" só pode acontecer se o Gemini devolver uma resposta sem nenhum item aproveitável. Se isso ocorrer, registre a frequência. Não é regressão do bug 11, mas deve ser raro. Com 2 ou mais em 5, investigue o prompt antes de encerrar a fase.

- [ ] **Passo 9: registrar o resultado.** Anote no relatório da fase:
  - os números de cobertura;
  - o total de testes de integração;
  - a saída do `XINFO GROUPS`;
  - o placar do `--repeat-each 5`.

  Não há commit neste passo, a menos que alguma correção tenha sido necessária, e nesse caso o commit segue o formato das tarefas anteriores.
## Fase 4 — patrimônio exclusivo do PRO (bug 6)

> **⚠️ Conflito com o plano.** Três ajustes mínimos. As decisões de desenho continuam as mesmas.
>
> 1. **UUID da feature.** O plano usa `f0000000-0000-0000-0000-000000000009`, mas o billing usa Zod 4. Lá, `z.string().uuid()` segue a RFC 9562 e recusa UUID com versão `0`. Isso inclui `featureId` em `internal-admin-plans.schema.ts:45,51`, `internal-admin-features.schema.ts:6` e os schemas do admin-service. O admin não conseguiria editar a feature pelo painel. Por isso usamos **`f0000000-0000-4000-8000-000000000009`**, que segue o padrão das features 1 a 8 do catálogo (`seed.ts` e `20260601100000_add_feature_catalog`).
> 2. **Nome da pasta da migration.** No plano, `2026092500000_...` tem 13 dígitos. O nome certo é **`20260925000000_add_wealth_management_feature`**, com 14 dígitos, depois da última migration existente, `20260911015046_add_payment_models`.
> 3. **Cobertura do finwise-hub.** Cobertura global de 90% não é possível nesta fase. O `vitest.config.ts` tem um piso de `statements 74 / lines 76`, com o comentário "reflete o patamar real de hoje". O critério do finwise-hub passa a ser:
>    - os thresholds configurados passam;
>    - o global não cai em relação à linha de base medida na Tarefa 4.3.1;
>    - cada arquivo criado ou alterado fica com ≥ 90% de statements e lines no relatório.
>
>    Billing e wealth continuam com 90% global.

**Objetivo:** usuário FREE recebe 402 em `/investments`, `/financings` e `/institutions`. PRO e FAMILY usam normalmente. O finwise-hub troca o conteúdo vazio ou zerado por um convite de upgrade. Com isso, o E2E `patrimonio` "FREE nao acessa (bug 6)" fica verde.

**Arquitetura:**
- **billing:** publica a feature BOOLEAN `wealth_management` em PRO e FAMILY, pelo seed e por uma migration aditiva e idempotente.
- **wealth:** passa a consultar `GET /internal/subscriptions/:userId/features` no billing a cada requisição, sem Redis e sem cache. O preHandler `checkFeature` responde:
  - 402 `{message, featureKey, upgradeHint}` quando o plano não tem a feature;
  - 503 quando o billing falha, por meio de um erro com `statusCode 503` que o error handler de `app.ts:123-139` já trata.
- **finwise-hub:** ganha:
  - o helper `isUpgradeRequiredError` / `retryUnlessUpgradeRequired`;
  - o componente `UpgradeRequiredCard`, extraído de `Analysis.tsx`;
  - retry desligado em 402 nos cinco queries de patrimônio.

**Stack:** Fastify 5, Prisma 7, Zod 4, Jest e WireMock 3.9.2 no billing e no wealth. React 18, TanStack Query v5 e Vitest no finwise-hub.

**Depende de:** Fase 0, para reconstruir as imagens na Tarefa 4.4. Não depende das Fases 1 a 3. O helper `ativarTrialPro` do E2E ainda tem o contorno do bug 2.

---

### Mapa de arquivos

| Serviço | Arquivo | Ação |
|---|---|---|
| billing | `billing-service/src/lib/feature-keys.ts` / `.test.ts` | alterar |
| core-finance | `core-finance-service/src/lib/feature-keys.ts` | alterar (cópia) |
| billing | `billing-service/prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql` | criar |
| billing | `billing-service/prisma/seed.ts` | alterar |
| billing | `billing-service/src/test/integration/wealth-management-feature.test.ts` | criar |
| wealth | `wealth-service/src/lib/feature-keys.ts` / `.test.ts` | criar |
| wealth | `wealth-service/src/lib/billing-service.client.ts` / `.test.ts` | alterar |
| wealth | `wealth-service/src/middlewares/check-feature.ts` / `.test.ts` | criar |
| wealth | `wealth-service/src/modules/{investments/investment,financings/financing,institutions/institution}.routes.ts` | alterar |
| wealth | `wealth-service/src/modules/wealth-feature-gate.test.ts` | criar |
| wealth | `wealth-service/podman-compose.integration.yml`, `scripts/test-integration-podman.{sh,cmd}` | alterar |
| wealth | `wealth-service/src/test/integration/helpers/{wiremock.ts (criar),runtime.ts,auth.ts}` | criar/alterar |
| wealth | `wealth-service/src/test/integration/{investments,financings,institutions}.test.ts` | alterar |
| wealth | `wealth-service/src/test/integration/feature-gate.test.ts` | criar |
| finwise-hub | `finwise-hub/src/lib/plan-gate.ts` + `src/test/lib/plan-gate.test.ts` | criar |
| finwise-hub | `finwise-hub/src/components/UpgradeRequiredCard.tsx` + `src/test/components/UpgradeRequiredCard.test.tsx` | criar |
| finwise-hub | `finwise-hub/src/pages/{Analysis,Investments,Financings,Dashboard}.tsx` | alterar |
| finwise-hub | `finwise-hub/src/components/settings/InstitutionPanel.tsx` | alterar |
| finwise-hub | `finwise-hub/src/hooks/{useInvestments,useFinancings,useInstitutions}.ts` | alterar |
| finwise-hub | `finwise-hub/src/test/hooks/{useInvestments.test.tsx,useFinancings.test.tsx,useInstitutions.test.ts}` | alterar |
| finwise-hub | `finwise-hub/src/test/pages/{Investments,Financings,Dashboard}.smoke.test.tsx`, `src/test/components/settings/PersonalizacaoTab.test.tsx` | alterar |

### Convenções desta fase

- Todos os comandos rodam em PowerShell, a partir da raiz do worktree: `C:\Users\mario\projetos\financas\.claude\worktrees\fix-bugs-e2e-2026-09-24`. Os `cd` são relativos a ela.
- Nos backends, rode um teste unitário isolado com `npx jest <caminho>`. Não use `npm test -- <caminho>`, porque no billing o script já é `jest src` e rodaria tudo.
- `npm run test:integration -- <padrão>` passa o padrão ao Jest pelo `"$@"` do script. Ele precisa do `bash` do Git no PATH e da porta 8088 livre: não rode duas integrações em paralelo.
- No finwise-hub, use sempre `npm.cmd` e `npx.cmd`, conforme o `finwise-hub/CLAUDE.md`.
- Todo commit termina com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

### Pré-requisitos (uma vez, antes da Tarefa 4.1.1)

- [ ] Confirme a branch: `git branch --show-current` deve mostrar a branch de trabalho das correções.
- [ ] Instale as dependências nos quatro projetos (o worktree não tem `node_modules`):
  ```powershell
  cd billing-service; npm ci; cd ..
  cd core-finance-service; npm ci; cd ..
  cd wealth-service; npm ci; npx prisma generate; cd ..
  cd finwise-hub; npm.cmd ci; cd ..
  ```
  `npx prisma generate` é necessário no wealth porque ele não tem `postinstall`, e o ts-jest faz checagem de tipos.
- [ ] Copie os `.env` do checkout principal. Eles são gitignored e o worktree não os tem. Sem eles:
  - o `podman compose` da Tarefa 4.4 sobe o billing e o wealth com `JWT_SECRET` e `INTERNAL_JWT_SECRET` vazios;
  - o finwise-hub fica sem `VITE_API_URL`;
  - o E2E fica sem configuração.
  ```powershell
  foreach ($p in 'billing-service','wealth-service','finwise-hub','e2e') {
    if (-not (Test-Path "$p/.env")) { Copy-Item "C:\Users\mario\projetos\financas\$p\.env" "$p/.env" }
  }
  git status --short   # nenhum .env deve aparecer (todos estão no .gitignore)
  cd e2e; npm ci; npx playwright install chromium; cd ..
  ```
- [ ] Leia as skills antes de editar:
  - billing: `billing-service/.claude/skills/prisma-safe-change.md` e `testing-workflow.md`;
  - wealth: `wealth-service/.claude/skills/service-module.md` e `testing-workflow.md`.

---

## Bloco 4.1 — billing-service

### Tarefa 4.1.1: chave `WEALTH_MANAGEMENT` no catálogo de chaves

**Files:**
- Modify: `billing-service/src/lib/feature-keys.test.ts`
- Modify: `billing-service/src/lib/feature-keys.ts`
- Modify: `core-finance-service/src/lib/feature-keys.ts` (cópia; não tem teste próprio)

**Interfaces:**
- Consumes: nada.
- Produces: `FEATURE_KEYS.WEALTH_MANAGEMENT = 'wealth_management'` e `FeatureKey`, que passa a incluir `'wealth_management'`, nos dois serviços.

- [ ] **Passo 1 — teste que falha.** Substitua todo o conteúdo de `billing-service/src/lib/feature-keys.test.ts` por:
  ```ts
  import { FEATURE_KEYS } from './feature-keys';

  describe('FEATURE_KEYS', () => {
    it('exports the canonical billing feature keys', () => {
      expect(FEATURE_KEYS).toEqual({
        TRANSACTIONS_PER_MONTH: 'transactions_per_month',
        BUDGETS_ACTIVE: 'budgets_active',
        ACCOUNTS_ACTIVE: 'accounts_active',
        GOALS_ACTIVE: 'goals_active',
        FAMILY_MEMBERS: 'family_members',
        AI_CATEGORIZATION: 'ai_categorization',
        INVOICE_PARSING: 'invoice_parsing',
        ADVANCED_ANALYTICS: 'advanced_analytics',
        WEALTH_MANAGEMENT: 'wealth_management',
      });
    });
  });
  ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd billing-service; npx jest src/lib/feature-keys.test.ts; cd ..
  ```
  Esperado: FAIL, com o diff `+ "WEALTH_MANAGEMENT": "wealth_management"`.
- [ ] **Passo 3 — implementação mínima.** Substitua todo o conteúdo de `billing-service/src/lib/feature-keys.ts` e também de `core-finance-service/src/lib/feature-keys.ts` (os dois ficam idênticos) por:
  ```ts
  export const FEATURE_KEYS = {
    TRANSACTIONS_PER_MONTH: 'transactions_per_month',
    BUDGETS_ACTIVE: 'budgets_active',
    ACCOUNTS_ACTIVE: 'accounts_active',
    GOALS_ACTIVE: 'goals_active',
    FAMILY_MEMBERS: 'family_members',
    AI_CATEGORIZATION: 'ai_categorization',
    INVOICE_PARSING: 'invoice_parsing',
    ADVANCED_ANALYTICS: 'advanced_analytics',
    WEALTH_MANAGEMENT: 'wealth_management',
  } as const;

  export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
  ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd billing-service; npx jest src/lib/feature-keys.test.ts; npm run typecheck; cd ..
  cd core-finance-service; npm run typecheck; cd ..
  ```
  Esperado: `1 passed` e os dois `tsc --noEmit` sem erro.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add billing-service/src/lib/feature-keys.ts billing-service/src/lib/feature-keys.test.ts core-finance-service/src/lib/feature-keys.ts
  git commit -m @'
  fix(billing): chave de feature wealth_management para o patrimonio (bug 6)

  Acrescenta WEALTH_MANAGEMENT ao catalogo de chaves do billing e a copia do
  core-finance-service.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.1.2: migration aditiva e seed da feature `wealth_management`

**Files:**
- Create: `billing-service/src/test/integration/wealth-management-feature.test.ts`
- Create: `billing-service/prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql`
- Modify: `billing-service/prisma/seed.ts`

**Interfaces:**
- Consumes: as tabelas `features` (unique `key`), `plan_features` (unique `(plan_id, feature_id)`) e `plans` (unique `type`, enum `plan_type`).
- Produces:
  - a linha `features` `{ id: 'f0000000-0000-4000-8000-000000000009', key: 'wealth_management', label: 'Investimentos e financiamentos', type: BOOLEAN, sort_order: 9 }`;
  - os vínculos `plan_features` com `limit NULL` para PRO e FAMILY;
  - no snapshot `GET /internal/subscriptions/:userId/features`, o item `{ featureKey: 'wealth_management', limit: null }` para quem é PRO ou FAMILY.

- [ ] **Passo 1 — teste que falha.** Crie `billing-service/src/test/integration/wealth-management-feature.test.ts`:
  ```ts
  import { randomUUID } from 'node:crypto';
  import { readFileSync } from 'node:fs';
  import { join } from 'node:path';
  import type { FastifyInstance } from 'fastify';
  import type { PrismaClient } from '@prisma/client';
  import {
    resetIntegrationDatabase,
    startIntegrationRuntime,
    stopIntegrationRuntime,
  } from './helpers/runtime';
  import { internalServiceHeader, seedPlans } from './helpers/auth';

  const WEALTH_FEATURE_ID = 'f0000000-0000-4000-8000-000000000009';
  const MIGRATION_SQL = join(
    __dirname,
    '../../../prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql',
  );

  let app: FastifyInstance;
  let prisma: PrismaClient;

  /**
   * O `migrate deploy` roda antes do Jest, num banco sem planos. Para provar o vinculo
   * com PRO e FAMILY, reaplicamos a mesma migration depois de semear os planos, como
   * aconteceria no banco de producao (que ja tem os planos).
   */
  async function applyWealthMigration(): Promise<void> {
    const statements = readFileSync(MIGRATION_SQL, 'utf8')
      .split(/;\s*$/m)
      .map((chunk) => chunk.replace(/^\s*--.*$/gm, '').trim())
      .filter(Boolean);

    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
  }

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
  });

  describe('Migration: feature wealth_management (bug 6)', () => {
    it('o migrate deploy cadastra a feature no catalogo como BOOLEAN, com UUID fixo', async () => {
      const feature = await prisma.feature.findUnique({ where: { key: 'wealth_management' } });

      expect(feature).toMatchObject({
        id: WEALTH_FEATURE_ID,
        label: 'Investimentos e financiamentos',
        type: 'BOOLEAN',
        unit: null,
      });
    });

    it('vincula a feature a PRO e FAMILY, nunca ao FREE, e pode rodar de novo sem duplicar', async () => {
      const plans = await seedPlans(prisma);

      await applyWealthMigration();
      await applyWealthMigration();

      const links = await prisma.planFeature.findMany({
        where: { featureId: WEALTH_FEATURE_ID },
        select: { planId: true, limit: true },
      });
      expect(links.map((link) => link.planId).sort()).toEqual([plans.pro, plans.family].sort());
      expect(links.every((link) => link.limit === null)).toBe(true);
    });

    it('o snapshot interno libera wealth_management para PRO e nao para FREE', async () => {
      const plans = await seedPlans(prisma);
      await applyWealthMigration();
      const proUserId = randomUUID();
      await prisma.userSubscription.create({
        data: { userId: proUserId, planId: plans.pro, status: 'ACTIVE' },
      });

      const pro = await app.inject({
        method: 'GET',
        url: `/internal/subscriptions/${proUserId}/features`,
        headers: internalServiceHeader('wealth-service'),
      });
      const free = await app.inject({
        method: 'GET',
        url: `/internal/subscriptions/${randomUUID()}/features`,
        headers: internalServiceHeader('wealth-service'),
      });

      expect(pro.statusCode).toBe(200);
      expect(pro.json().features).toContainEqual({ featureKey: 'wealth_management', limit: null });
      expect(free.statusCode).toBe(200);
      expect(free.json().features).not.toContainEqual(
        expect.objectContaining({ featureKey: 'wealth_management' }),
      );
    });
  });
  ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd billing-service; npm run test:integration -- wealth-management-feature; cd ..
  ```
  Esperado: 3 falhas.
  - O teste 1 falha em `toMatchObject` com `Received: null`.
  - Os testes 2 e 3 falham com `ENOENT: no such file or directory ... 20260925000000_add_wealth_management_feature/migration.sql`.
- [ ] **Passo 3 — implementação mínima: migration.** Crie `billing-service/prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql`:
  ```sql
  -- Bug 6: investimentos, financiamentos e instituicoes (wealth-service) passam a ser
  -- exclusivos de PRO e FAMILY. Aditiva e idempotente: o deploy so roda
  -- `prisma migrate deploy` (sem seed), entao a feature e os vinculos nascem aqui.
  INSERT INTO "features" ("id", "key", "label", "description", "type", "unit", "sort_order")
  VALUES ('f0000000-0000-4000-8000-000000000009', 'wealth_management', 'Investimentos e financiamentos', NULL, 'BOOLEAN', NULL, 9)
  ON CONFLICT ("key") DO NOTHING;

  -- Vincula aos planos pagos existentes, localizados por tipo (os ids variam por ambiente).
  INSERT INTO "plan_features" ("id", "plan_id", "feature_id", "limit")
  SELECT gen_random_uuid(), p."id", f."id", NULL
  FROM "plans" p
  JOIN "features" f ON f."key" = 'wealth_management'
  WHERE p."type" IN ('PRO', 'FAMILY')
  ON CONFLICT ("plan_id", "feature_id") DO NOTHING;
  ```
- [ ] **Passo 4 — implementação mínima: seed.** Em `billing-service/prisma/seed.ts`:
  - Em `FEATURE_CATALOG`, depois da linha de `goals_active`, acrescente:
    ```ts
      { id: 'f0000000-0000-4000-8000-000000000009', key: 'wealth_management', label: 'Investimentos e financiamentos', type: 'BOOLEAN' as const, unit: null, sortOrder: 9 },
    ```
  - No `features:` do PRO, depois de `{ key: 'goals_active', limit: null },`, acrescente:
    ```ts
        { key: 'wealth_management', limit: null },
    ```
  - No `features:` do FAMILY, depois de `{ key: 'goals_active', limit: null },` e antes de `family_members`, acrescente:
    ```ts
        { key: 'wealth_management', limit: null },
    ```
  - O FREE não muda. O `buildFreeFallback` (`billing.service.ts:53-74`) também não muda.
- [ ] **Passo 5 — ver passar.**
  ```powershell
  cd billing-service; npm run test:integration -- wealth-management-feature; cd ..
  ```
  Esperado: `3 passed`. O log do script mostra `Applying migration 20260925000000_add_wealth_management_feature`, sem erro de SQL.
- [ ] **Passo 6 — commit.**
  ```powershell
  git add billing-service/prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql billing-service/prisma/seed.ts billing-service/src/test/integration/wealth-management-feature.test.ts
  git commit -m @'
  fix(billing): feature wealth_management em PRO e FAMILY (bug 6)

  Migration aditiva e idempotente (INSERT ... ON CONFLICT DO NOTHING) cadastra a
  feature e a vincula aos planos pagos existentes, ja que o deploy so roda
  migrate deploy. O seed ganha a mesma entrada. UUID no padrao v4 do catalogo
  (f0000000-0000-4000-8000-000000000009) para passar no z.uuid() do Zod 4.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

## Bloco 4.2 — wealth-service

### Tarefa 4.2.1: chaves locais e consulta de features no cliente do billing

**Files:**
- Create: `wealth-service/src/lib/feature-keys.ts`, `wealth-service/src/lib/feature-keys.test.ts`
- Modify: `wealth-service/src/lib/billing-service.client.ts`, `wealth-service/src/lib/billing-service.client.test.ts`

**Interfaces:**
- Consumes: `GET {BILLING_SERVICE_URL}/internal/subscriptions/:userId/features`, com `x-service-token` (`signInternalToken('billing-service')`, `iss: wealth-service`). A resposta é `SubscriptionSnapshot`.
- Produces:
  - `FEATURE_KEYS.WEALTH_MANAGEMENT` e o tipo `FeatureKey`;
  - `BillingServiceClient.getSubscriptionInfo(userId): Promise<SubscriptionSnapshot>`, sem cache;
  - `BillingServiceClient.hasFeatureAccess(userId, featureKey): Promise<boolean>`, que lança `Error` se o billing responder fora de 2xx ou falhar na rede;
  - `getFamilyMembership`, com o comportamento inalterado.

- [ ] **Passo 1 — testes que falham.** Crie `wealth-service/src/lib/feature-keys.test.ts`:
  ```ts
  import { FEATURE_KEYS } from './feature-keys';

  describe('FEATURE_KEYS (wealth-service)', () => {
    it('espelha a chave canonica do billing usada pelo gate de patrimonio', () => {
      expect(FEATURE_KEYS).toEqual({ WEALTH_MANAGEMENT: 'wealth_management' });
    });
  });
  ```
  Em `wealth-service/src/lib/billing-service.client.test.ts`:
  - acrescente, logo abaixo de `const membership = ...`:
    ```ts
    const snapshot = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'ACTIVE',
      features: [{ featureKey: 'wealth_management', limit: null }],
      generatedAt: '2026-09-24T00:00:00.000Z',
    };
    ```
  - dentro do `describe('BillingServiceClient', ...)`, depois do teste `'assina o token interno com emissor e destino'`, acrescente:
    ```ts
    it('busca o snapshot de features no billing a cada chamada (sem cache local)', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => snapshot });

      await expect(client.getSubscriptionInfo('user-1')).resolves.toEqual(snapshot);
      await client.getSubscriptionInfo('user-1');

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('http://billing.test/internal/subscriptions/user-1/features');
      expect(init.headers['x-service-token']).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
      expect(init.signal).toBeDefined();
    });

    it('hasFeatureAccess: true quando a feature esta no plano', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => snapshot });

      await expect(client.hasFeatureAccess('user-1', 'wealth_management')).resolves.toBe(true);
    });

    it('hasFeatureAccess: false quando a feature nao esta no plano', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...snapshot, features: [] }) });

      await expect(client.hasFeatureAccess('user-1', 'wealth_management')).resolves.toBe(false);
    });

    it('lanca erro quando o billing falha na consulta de features', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 });

      await expect(client.getSubscriptionInfo('user-1')).rejects.toThrow(
        'Billing service feature lookup failed with status 500',
      );
    });
    ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd wealth-service; npx jest src/lib/feature-keys.test.ts src/lib/billing-service.client.test.ts; cd ..
  ```
  Esperado:
  - `feature-keys.test.ts` falha com `Cannot find module './feature-keys'`;
  - `billing-service.client.test.ts` falha na compilação do ts-jest com `Property 'getSubscriptionInfo' does not exist on type 'BillingServiceClient'` e `Property 'hasFeatureAccess' does not exist`.
- [ ] **Passo 3 — implementação mínima.** Crie `wealth-service/src/lib/feature-keys.ts`:
  ```ts
  /**
   * Chaves de feature do billing-service consultadas por este servico. A fonte canonica
   * e `billing-service/src/lib/feature-keys.ts`; aqui fica so o que o wealth usa.
   */
  export const FEATURE_KEYS = {
    WEALTH_MANAGEMENT: 'wealth_management',
  } as const;

  export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
  ```
  Substitua todo o conteúdo de `wealth-service/src/lib/billing-service.client.ts` por:
  ```ts
  import { env } from '../config/env';
  import { getLogContext } from './logger-instance';
  import { signInternalToken } from './internal-jwt';

  export interface FamilyMembershipSnapshot {
    userId: string;
    familyGroupId: string | null;
    memberIds: string[];
  }

  export interface SubscriptionFeatureInfo {
    featureKey: string;
    limit: number | null;
  }

  export interface SubscriptionSnapshot {
    userId: string;
    planType: 'FREE' | 'PRO' | 'FAMILY';
    effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
    status: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE';
    features: SubscriptionFeatureInfo[];
    generatedAt: string;
  }

  /**
   * Sem cache local de proposito: este servico nao tem Redis e nao consome
   * `billing.plan_updated`, entao qualquer cache aqui manteria acesso de quem acabou de
   * sair do grupo ou de fazer downgrade. A composicao familiar so e consultada em
   * requisicoes com escopo diferente de `self`; as features sao consultadas a cada
   * requisicao pelo gate de patrimonio (`checkFeature`), e em troca o upgrade vale na hora.
   */
  export class BillingServiceClient {
    async getSubscriptionInfo(userId: string): Promise<SubscriptionSnapshot> {
      const response = await this.get(`/internal/subscriptions/${userId}/features`);

      if (!response.ok) {
        throw new Error(`Billing service feature lookup failed with status ${response.status}`);
      }

      return response.json() as Promise<SubscriptionSnapshot>;
    }

    async hasFeatureAccess(userId: string, featureKey: string): Promise<boolean> {
      const info = await this.getSubscriptionInfo(userId);
      return info.features.some((feature) => feature.featureKey === featureKey);
    }

    async getFamilyMembership(userId: string): Promise<FamilyMembershipSnapshot> {
      const response = await this.get(`/internal/subscriptions/${userId}/family`);

      if (!response.ok) {
        throw new Error(`Billing service family lookup failed with status ${response.status}`);
      }

      return response.json() as Promise<FamilyMembershipSnapshot>;
    }

    private get(path: string): Promise<Response> {
      return fetch(new URL(path, env.BILLING_SERVICE_URL), {
        headers: {
          'x-service-token': signInternalToken('billing-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        signal: AbortSignal.timeout(5000),
      });
    }
  }

  export const billingServiceClient = new BillingServiceClient();
  ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd wealth-service; npx jest src/lib/feature-keys.test.ts src/lib/billing-service.client.test.ts src/lib/data-scope.test.ts; npm run typecheck; cd ..
  ```
  Esperado: todos passam. O teste de `getFamilyMembership` segue verde, e o `data-scope.test.ts` confirma que o consumidor atual não quebrou. `tsc` fica sem erro.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add wealth-service/src/lib/feature-keys.ts wealth-service/src/lib/feature-keys.test.ts wealth-service/src/lib/billing-service.client.ts wealth-service/src/lib/billing-service.client.test.ts
  git commit -m @'
  fix(wealth): consulta de features do plano no billing (bug 6)

  O cliente do billing ganha getSubscriptionInfo e hasFeatureAccess, sem cache:
  o wealth nao tem Redis e uma chamada por requisicao faz o upgrade valer na hora.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.2.2: middleware `checkFeature` (402 / 503)

**Files:**
- Create: `wealth-service/src/middlewares/check-feature.test.ts`
- Create: `wealth-service/src/middlewares/check-feature.ts`

**Interfaces:**
- Consumes: `billingServiceClient.hasFeatureAccess` (Tarefa 4.2.1), `FeatureKey` e `request.user.sub` (preenchido por `verifyJWT`).
- Produces:
  - `checkFeature(featureKey, gate?)`, um preHandler assíncrono;
  - a interface `FeatureGate`;
  - `FeatureGateUnavailableError`, com `statusCode 503` e a mensagem `Não foi possível verificar o seu plano agora. Tente novamente em instantes.`;
  - a resposta 402 `{ message: 'Esta funcionalidade requer um plano superior.', featureKey, upgradeHint }`.

- [ ] **Passo 1 — teste que falha.** Crie `wealth-service/src/middlewares/check-feature.test.ts`:
  ```ts
  jest.mock('../lib/billing-service.client', () => ({
    billingServiceClient: { hasFeatureAccess: jest.fn() },
  }));

  import { billingServiceClient } from '../lib/billing-service.client';
  import { FEATURE_KEYS } from '../lib/feature-keys';
  import { checkFeature, FeatureGateUnavailableError } from './check-feature';

  function makeRequest(sub = 'user-1') {
    return { user: { sub, token: 'token' }, log: { warn: jest.fn() } } as any;
  }

  function makeReply() {
    const reply: any = {};
    reply.status = jest.fn(() => reply);
    reply.send = jest.fn(() => reply);
    return reply;
  }

  describe('checkFeature', () => {
    it('deixa a requisicao seguir quando o plano tem a feature', async () => {
      const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(true) };
      const reply = makeReply();

      await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(makeRequest(), reply);

      expect(gate.hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
      expect(reply.status).not.toHaveBeenCalled();
    });

    it('responde 402 com featureKey e upgradeHint quando o plano nao tem a feature', async () => {
      const gate = { hasFeatureAccess: jest.fn().mockResolvedValue(false) };
      const reply = makeReply();

      await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(makeRequest(), reply);

      expect(reply.status).toHaveBeenCalledWith(402);
      expect(reply.send).toHaveBeenCalledWith({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: 'wealth_management',
        upgradeHint:
          'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    });

    it('lanca erro 503 (sem responder 402) quando o billing falha', async () => {
      const gate = { hasFeatureAccess: jest.fn().mockRejectedValue(new Error('status 500')) };
      const reply = makeReply();
      const request = makeRequest();

      const run = checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(request, reply);

      await expect(run).rejects.toBeInstanceOf(FeatureGateUnavailableError);
      await expect(run).rejects.toMatchObject({
        statusCode: 503,
        message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
      });
      expect(reply.status).not.toHaveBeenCalled();
      expect(request.log.warn).toHaveBeenCalledWith(
        { featureKey: 'wealth_management', error: 'status 500' },
        'Feature gate lookup failed',
      );
    });

    it('registra aviso com a mensagem crua quando o billing rejeita com valor que nao e Error', async () => {
      const gate = { hasFeatureAccess: jest.fn().mockRejectedValue('timeout') };
      const request = makeRequest();

      await expect(
        checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT, gate)(request, makeReply()),
      ).rejects.toMatchObject({ statusCode: 503 });
      expect(request.log.warn).toHaveBeenCalledWith(
        { featureKey: 'wealth_management', error: 'timeout' },
        'Feature gate lookup failed',
      );
    });

    it('usa o cliente do billing como gate padrao', async () => {
      (billingServiceClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);

      await checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT)(makeRequest('user-2'), makeReply());

      expect(billingServiceClient.hasFeatureAccess).toHaveBeenCalledWith('user-2', 'wealth_management');
    });
  });
  ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd wealth-service; npx jest src/middlewares/check-feature.test.ts; cd ..
  ```
  Esperado: FAIL com `Cannot find module './check-feature'`.
- [ ] **Passo 3 — implementação mínima.** Crie `wealth-service/src/middlewares/check-feature.ts`:
  ```ts
  import type { FastifyReply, FastifyRequest } from 'fastify';
  import { billingServiceClient } from '../lib/billing-service.client';
  import type { FeatureKey } from '../lib/feature-keys';

  export interface FeatureGate {
    hasFeatureAccess(userId: string, featureKey: string): Promise<boolean>;
  }

  /**
   * Falha ao consultar o billing. O `statusCode` faz o error handler de `app.ts` responder
   * 503: sem a resposta do billing o gate nao libera (fail-closed), e tambem nao responde
   * 402, que mandaria um assinante PRO fazer upgrade.
   */
  export class FeatureGateUnavailableError extends Error {
    readonly statusCode = 503;

    constructor() {
      super('Não foi possível verificar o seu plano agora. Tente novamente em instantes.');
      this.name = 'FeatureGateUnavailableError';
    }
  }

  /**
   * preHandler que exige a feature no plano do usuario. Espelha o middleware do
   * core-finance-service, mas sem cache: o wealth-service nao tem Redis e consulta o
   * billing a cada requisicao.
   */
  export function checkFeature(featureKey: FeatureKey, gate: FeatureGate = billingServiceClient) {
    return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> => {
      const { sub: userId } = request.user;

      let hasAccess: boolean;
      try {
        hasAccess = await gate.hasFeatureAccess(userId, featureKey);
      } catch (error) {
        request.log.warn(
          { featureKey, error: error instanceof Error ? error.message : String(error) },
          'Feature gate lookup failed',
        );
        throw new FeatureGateUnavailableError();
      }

      if (!hasAccess) {
        return reply.status(402).send({
          message: 'Esta funcionalidade requer um plano superior.',
          featureKey,
          upgradeHint:
            'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
        });
      }
    };
  }
  ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd wealth-service; npx jest src/middlewares/check-feature.test.ts; npm run typecheck; cd ..
  ```
  Esperado: `5 passed` e `tsc` sem erro.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add wealth-service/src/middlewares/check-feature.ts wealth-service/src/middlewares/check-feature.test.ts
  git commit -m @'
  fix(wealth): middleware checkFeature com 402 e 503 (bug 6)

  Espelha o check-feature do core-finance: 402 {message, featureKey, upgradeHint}
  sem a feature; falha do billing vira erro statusCode 503, tratado pelo error
  handler do app (fail-closed).

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.2.3: WireMock do billing na integração do wealth

Esta tarefa só prepara a infraestrutura de teste. Não há ciclo RED: a prova é a suíte de integração atual continuar verde, já com cada usuário stubado como PRO. O gate entra na Tarefa 4.2.4.

**Files:**
- Modify: `wealth-service/podman-compose.integration.yml`
- Modify: `wealth-service/scripts/test-integration-podman.sh` (só a mensagem)
- Modify: `wealth-service/scripts/test-integration-podman.cmd`. Hoje faltam nele `BILLING_SERVICE_URL` e `INTERNAL_JWT_SECRET`, que o `env.ts` exige, e o script falha na validação do ambiente.
- Create: `wealth-service/src/test/integration/helpers/wiremock.ts`
- Modify: `wealth-service/src/test/integration/helpers/runtime.ts`, `wealth-service/src/test/integration/helpers/auth.ts`
- Modify: `wealth-service/src/test/integration/{investments,financings,institutions}.test.ts`

**Interfaces:**
- Consumes:
  - WireMock 3.9.2 em `localhost:8088`. O `.env.integration` já tem `BILLING_SERVICE_URL=http://localhost:8088`, e o CI (`.github/workflows/ci.yml:290-292`) já sobe o WireMock na 8088 para todos os serviços, inclusive o wealth. O CI não muda.
  - A admin API do WireMock: `/__admin/mappings`, `/__admin/requests` e `/__admin/requests/count`.
- Produces:
  - `WIREMOCK_URL`;
  - `resetWiremock(baseUrl)`;
  - `stubBillingFeatures(baseUrl, userId, features, planType?)`;
  - `stubBillingFeaturesFailure(baseUrl, userId, status?)`;
  - `countBillingFeatureRequests(baseUrl, userId)`;
  - `proFeatures()` e `freeFeatures()`;
  - `makeProUser(app, overrides?)`.

- [ ] **Passo 1 — compose e scripts.** Substitua todo o conteúdo de `wealth-service/podman-compose.integration.yml` por:
  ```yaml
  services:
    postgres:
      image: postgres:16-alpine
      environment:
        POSTGRES_USER: postgres
        POSTGRES_PASSWORD: postgres
        POSTGRES_DB: wealth_integration
      ports:
        - "5433:5432"
      healthcheck:
        test: ["CMD-SHELL", "pg_isready -U postgres"]
        interval: 3s
        timeout: 3s
        retries: 20

    # Faz o papel do billing-service (gate de patrimonio e visao familiar).
    wiremock:
      image: wiremock/wiremock:3.9.2
      command: ["--port", "8080"]
      ports:
        - "8088:8080"
  ```
  Em `wealth-service/scripts/test-integration-podman.sh`, troque a linha `echo "[integration] subindo Postgres via Podman..."` por:
  ```bash
  echo "[integration] subindo Postgres/WireMock via Podman..."
  ```
  Substitua todo o conteúdo de `wealth-service/scripts/test-integration-podman.cmd` por:
  ```bat
  @echo off
  setlocal
  set COMPOSE_FILE=podman-compose.integration.yml

  podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

  set INTEGRATION_EXTERNAL_SERVICES=true
  set NODE_ENV=test
  set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/wealth_integration?schema=public
  set JWT_SECRET=integration-jwt-secret-0123456789abcdef
  set CORS_ORIGIN=*
  set BILLING_SERVICE_URL=http://localhost:8088
  set INTERNAL_JWT_SECRET=integration-internal-jwt-secret-0123456789ab

  call npx prisma migrate deploy
  call npx jest --config jest.integration.config.js --runInBand %*
  set EXITCODE=%ERRORLEVEL%

  :down
  podman compose -f %COMPOSE_FILE% down -v
  exit /b %EXITCODE%
  ```
- [ ] **Passo 2 — helpers.** Crie `wealth-service/src/test/integration/helpers/wiremock.ts`:
  ```ts
  /**
   * Helpers para programar o WireMock que faz o papel do billing-service nos testes de
   * integracao do wealth-service. Espelha `core-finance-service/src/test/integration/helpers/wiremock.ts`.
   */

  export type SubscriptionFeatureInfo = {
    featureKey: string;
    limit: number | null;
  };

  type PlanType = 'FREE' | 'PRO' | 'FAMILY';

  async function waitForWiremock(baseUrl: string, attempts = 30): Promise<void> {
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await fetch(`${baseUrl}/__admin/mappings`);
        if (res.ok) return;
      } catch {
        // ainda subindo
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`WireMock nao respondeu em ${baseUrl} apos ${attempts} tentativas`);
  }

  /** Limpa os stubs e o historico de requisicoes (usado nas contagens). */
  export async function resetWiremock(baseUrl: string): Promise<void> {
    await waitForWiremock(baseUrl);
    await fetch(`${baseUrl}/__admin/mappings`, { method: 'DELETE' });
    await fetch(`${baseUrl}/__admin/requests`, { method: 'DELETE' });
  }

  async function postMapping(baseUrl: string, mapping: unknown): Promise<void> {
    await waitForWiremock(baseUrl);
    const response = await fetch(`${baseUrl}/__admin/mappings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mapping),
    });
    if (!response.ok) {
      throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
    }
  }

  // GET /internal/subscriptions/:userId/features -> SubscriptionSnapshot

  /**
   * Programa o snapshot de assinatura de um usuario. A presenca de `wealth_management`
   * em `features` libera investimentos, financiamentos e instituicoes. Stubs de mesma
   * prioridade: o mais recente vence (usado para simular upgrade no meio do teste).
   */
  export async function stubBillingFeatures(
    baseUrl: string,
    userId: string,
    features: SubscriptionFeatureInfo[],
    planType: PlanType = 'PRO',
  ): Promise<void> {
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          userId,
          planType,
          effectivePlanType: planType,
          status: 'ACTIVE',
          features,
          generatedAt: new Date().toISOString(),
        },
      },
    });
  }

  /** Billing respondendo erro na consulta de features de um usuario. */
  export async function stubBillingFeaturesFailure(
    baseUrl: string,
    userId: string,
    status = 500,
  ): Promise<void> {
    await postMapping(baseUrl, {
      priority: 1,
      request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
      response: {
        status,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { message: 'Billing indisponivel' },
      },
    });
  }

  /** Quantas vezes o wealth consultou as features do usuario no billing. */
  export async function countBillingFeatureRequests(baseUrl: string, userId: string): Promise<number> {
    const response = await fetch(`${baseUrl}/__admin/requests/count`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` }),
    });
    const { count } = (await response.json()) as { count: number };
    return count;
  }

  /** Features de um plano PRO, como o billing devolve depois da migration do bug 6. */
  export function proFeatures(): SubscriptionFeatureInfo[] {
    return [
      { featureKey: 'transactions_per_month', limit: null },
      { featureKey: 'budgets_active', limit: null },
      { featureKey: 'ai_categorization', limit: null },
      { featureKey: 'invoice_parsing', limit: null },
      { featureKey: 'advanced_analytics', limit: null },
      { featureKey: 'accounts_active', limit: null },
      { featureKey: 'goals_active', limit: null },
      { featureKey: 'wealth_management', limit: null },
    ];
  }

  /** Features de um plano FREE: sem `wealth_management`. */
  export function freeFeatures(): SubscriptionFeatureInfo[] {
    return [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
      { featureKey: 'accounts_active', limit: 2 },
      { featureKey: 'goals_active', limit: 2 },
    ];
  }
  ```
  Em `wealth-service/src/test/integration/helpers/runtime.ts`, acrescente depois de `let runtime: IntegrationRuntime | null = null;`:
  ```ts
  /** WireMock que faz o papel do billing-service (mesma base do BILLING_SERVICE_URL). */
  export const WIREMOCK_URL = process.env.BILLING_SERVICE_URL ?? 'http://localhost:8088';
  ```
  Em `wealth-service/src/test/integration/helpers/auth.ts`:
  - troque as duas primeiras linhas de import por:
    ```ts
    import { randomUUID } from 'node:crypto';
    import type { FastifyInstance } from 'fastify';
    import { WIREMOCK_URL } from './runtime';
    import { proFeatures, stubBillingFeatures } from './wiremock';
    ```
  - acrescente ao fim do arquivo:
    ```ts
    /**
     * Usuario com plano PRO no billing (WireMock). O gate de patrimonio consulta
     * `GET /internal/subscriptions/:userId/features` a cada requisicao, entao todo
     * usuario que precisa acessar investimentos, financiamentos ou instituicoes nasce aqui.
     */
    export async function makeProUser(
      app: FastifyInstance,
      overrides: Partial<{ userId: string }> = {},
    ): Promise<FakeUser> {
      const user = makeUser(app, overrides);
      await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'PRO');
      return user;
    }
    ```
- [ ] **Passo 3 — testes atuais passam a usar PRO.** Faça isto em cada um de `investments.test.ts`, `financings.test.ts` e `institutions.test.ts`, em `wealth-service/src/test/integration/`:
  1. Troque o bloco de imports de `./helpers/runtime` e `./helpers/auth` por:
     ```ts
     import {
       resetIntegrationDatabase,
       startIntegrationRuntime,
       stopIntegrationRuntime,
       WIREMOCK_URL,
     } from './helpers/runtime';
     import { authHeader, makeProUser } from './helpers/auth';
     import { resetWiremock } from './helpers/wiremock';
     ```
  2. Troque o `beforeEach` por:
     ```ts
     beforeEach(async () => {
       await resetIntegrationDatabase(prisma);
       await resetWiremock(WIREMOCK_URL);
     });
     ```
  3. Substitua **todas** as ocorrências de `makeUser(app)` por `await makeProUser(app)` (Edit com `replace_all`). As 8 ocorrências de `investments.test.ts`, as 7 de `financings.test.ts` e as 9 de `institutions.test.ts` estão todas dentro de `it(async ...)`. Os testes de 401 não criam usuário e ficam como estão.
- [ ] **Passo 4 — rodar a suíte (deve continuar verde).**
  ```powershell
  cd wealth-service; npm run test:integration; npm run typecheck; cd ..
  ```
  Esperado:
  - o log mostra `subindo Postgres/WireMock`;
  - todos os testes das três suítes passam, com as mesmas contagens de antes;
  - `tsc` fica sem erro.

  Se aparecer `WireMock nao respondeu`, a porta 8088 está ocupada por outra integração: rode `podman ps` e derrube o compose antigo.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add wealth-service/podman-compose.integration.yml wealth-service/scripts/test-integration-podman.sh wealth-service/scripts/test-integration-podman.cmd wealth-service/src/test/integration/helpers/wiremock.ts wealth-service/src/test/integration/helpers/runtime.ts wealth-service/src/test/integration/helpers/auth.ts wealth-service/src/test/integration/investments.test.ts wealth-service/src/test/integration/financings.test.ts wealth-service/src/test/integration/institutions.test.ts
  git commit -m @'
  fix(wealth): WireMock do billing na integracao (bug 6)

  Sobe WireMock na 8088 no compose de integracao (o CI ja sobe), cria os helpers
  stubBillingFeatures/proFeatures/freeFeatures e makeProUser, e os testes atuais
  passam a stubar PRO. O .cmd ganha BILLING_SERVICE_URL e INTERNAL_JWT_SECRET,
  que o env.ts exige.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.2.4: gate nas rotas de investimentos, financiamentos e instituições

**Files:**
- Create: `wealth-service/src/modules/wealth-feature-gate.test.ts` (unitário, com `app.inject` e mocks)
- Create: `wealth-service/src/test/integration/feature-gate.test.ts`
- Modify: `wealth-service/src/modules/investments/investment.routes.ts`, `wealth-service/src/modules/financings/financing.routes.ts`, `wealth-service/src/modules/institutions/institution.routes.ts`

**Interfaces:**
- Consumes: `checkFeature` e `FeatureGateUnavailableError` (Tarefa 4.2.2), `FEATURE_KEYS.WEALTH_MANAGEMENT` (4.2.1) e os helpers de integração (4.2.3).
- Produces: todas as rotas sob `/investments`, `/financings` e `/institutions` respondem:
  - 401 quando não há JWT. O `onRequest` barra antes de consultar o billing.
  - 402 quando o plano não tem a feature.
  - 503 `{ message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.' }` quando o billing falha.
  - Nos demais casos, o comportamento de hoje.

  A validação de corpo (400) roda antes do preHandler, no ciclo de vida do Fastify.

- [ ] **Passo 1 — teste unitário que falha.** Crie `wealth-service/src/modules/wealth-feature-gate.test.ts`:
  ```ts
  jest.mock('../lib/billing-service.client', () => ({
    billingServiceClient: { hasFeatureAccess: jest.fn(), getFamilyMembership: jest.fn() },
  }));

  jest.mock('../lib/prisma', () => ({
    prisma: {
      investment: { findMany: jest.fn(), count: jest.fn() },
      financing: { findMany: jest.fn(), count: jest.fn() },
      institution: { findMany: jest.fn() },
    },
  }));

  import { app } from '../app';
  import { billingServiceClient } from '../lib/billing-service.client';
  import { prisma } from '../lib/prisma';

  const hasFeatureAccess = billingServiceClient.hasFeatureAccess as jest.Mock;
  const prismaMock = prisma as any;
  let token: string;

  beforeAll(async () => {
    await app.ready();
    token = app.jwt.sign({ sub: 'user-1' });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    prismaMock.investment.findMany.mockResolvedValue([]);
    prismaMock.investment.count.mockResolvedValue(0);
    prismaMock.financing.findMany.mockResolvedValue([]);
    prismaMock.financing.count.mockResolvedValue(0);
    prismaMock.institution.findMany.mockResolvedValue([]);
  });

  describe.each(['/investments', '/financings', '/institutions'])('gate de patrimonio em GET %s', (url) => {
    it('responde 402 com a feature wealth_management para quem nao tem o plano', async () => {
      hasFeatureAccess.mockResolvedValue(false);

      const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

      expect(res.statusCode).toBe(402);
      expect(res.json()).toMatchObject({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: 'wealth_management',
      });
      expect(hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
    });

    it('deixa passar quem tem o plano', async () => {
      hasFeatureAccess.mockResolvedValue(true);

      const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

      expect(res.statusCode).toBe(200);
    });

    it('responde 503 quando o billing nao responde', async () => {
      hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 500'));

      const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({
        message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
      });
    });

    it('responde 401 sem consultar o billing quando nao ha token', async () => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(401);
      expect(hasFeatureAccess).not.toHaveBeenCalled();
    });
  });
  ```
- [ ] **Passo 2 — teste de integração que falha.** Crie `wealth-service/src/test/integration/feature-gate.test.ts`:
  ```ts
  import type { FastifyInstance } from 'fastify';
  import type { PrismaClient } from '@prisma/client';
  import {
    resetIntegrationDatabase,
    startIntegrationRuntime,
    stopIntegrationRuntime,
    WIREMOCK_URL,
  } from './helpers/runtime';
  import { authHeader, makeProUser, makeUser } from './helpers/auth';
  import {
    countBillingFeatureRequests,
    freeFeatures,
    proFeatures,
    resetWiremock,
    stubBillingFeatures,
    stubBillingFeaturesFailure,
  } from './helpers/wiremock';

  let app: FastifyInstance;
  let prisma: PrismaClient;

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
    await resetWiremock(WIREMOCK_URL);
  });

  const ROUTES = [
    {
      name: 'investimentos',
      url: '/investments',
      payload: { name: 'CDB Gate', amount: 100 },
      count: () => prisma.investment.count(),
    },
    {
      name: 'financiamentos',
      url: '/financings',
      payload: {
        name: 'Carro Gate',
        type: 'vehicle',
        total_amount: 30000,
        monthly_payment: 1000,
        installments_total: 30,
        start_date: '2026-01-10',
      },
      count: () => prisma.financing.count(),
    },
    {
      name: 'instituicoes',
      url: '/institutions',
      payload: { name: 'Banco Gate', sigla: 'BG', color: '#0055AA' },
      count: () => prisma.institution.count(),
    },
  ];

  describe.each(ROUTES)('Jornada: gate de patrimonio em $name (bug 6)', ({ url, payload, count }) => {
    it('FREE recebe 402 com a feature wealth_management e nada e gravado', async () => {
      const user = makeUser(app);
      await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

      const listed = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });
      const created = await app.inject({ method: 'POST', url, headers: authHeader(user.token), payload });

      expect(listed.statusCode).toBe(402);
      expect(listed.json()).toMatchObject({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: 'wealth_management',
      });
      expect(created.statusCode).toBe(402);
      expect(await count()).toBe(0);
    });

    it('PRO cria (201) e lista (200)', async () => {
      const user = await makeProUser(app);

      const created = await app.inject({ method: 'POST', url, headers: authHeader(user.token), payload });
      const listed = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });

      expect(created.statusCode).toBe(201);
      expect(listed.statusCode).toBe(200);
    });

    it('billing fora do ar responde 503, sem liberar nem pedir upgrade', async () => {
      const user = makeUser(app);
      await stubBillingFeaturesFailure(WIREMOCK_URL, user.userId, 500);

      const res = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });

      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({
        message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
      });
    });
  });

  describe('Jornada: gate sem cache', () => {
    it('consulta o billing a cada requisicao, entao o upgrade vale na hora', async () => {
      const user = makeUser(app);
      await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
      const before = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

      await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'PRO');
      const after = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

      expect(before.statusCode).toBe(402);
      expect(after.statusCode).toBe(200);
      expect(await countBillingFeatureRequests(WIREMOCK_URL, user.userId)).toBe(2);
    });
  });
  ```
- [ ] **Passo 3 — ver falhar.**
  ```powershell
  cd wealth-service; npx jest src/modules/wealth-feature-gate.test.ts; npm run test:integration -- feature-gate; cd ..
  ```
  Esperado:
  - **Unitário:**
    - 6 falhas: os casos 402 e 503 das três rotas, com `Expected: 402 / Received: 200` e `Expected: 503 / Received: 200`.
    - Os casos "deixa passar" e 401 passam.
  - **Integração:**
    - 7 falhas: as 3 do "FREE recebe 402" (`Received: 200` ou `201`), as 3 do 503 (`Received: 200`) e a do "sem cache" (`Expected: 402 / Received: 200`).
    - Os 3 "PRO cria e lista" passam.
- [ ] **Passo 4 — implementação mínima.** Nos três arquivos de rotas:
  1. Acrescente os imports junto dos demais:
     ```ts
     import { FEATURE_KEYS } from '../../lib/feature-keys';
     import { checkFeature } from '../../middlewares/check-feature';
     ```
  2. Logo depois da linha `typedApp.addHook('onRequest', verifyJWT);`, acrescente:
     ```ts
     // Patrimonio (investimentos, financiamentos e instituicoes) e exclusivo dos planos pagos.
     typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT));
     ```
  Arquivos:
  - `wealth-service/src/modules/investments/investment.routes.ts` (hook na linha 17);
  - `wealth-service/src/modules/financings/financing.routes.ts` (linha 17);
  - `wealth-service/src/modules/institutions/institution.routes.ts` (linha 18).

  Instituições também entram no gate porque, no front, só aparecem no `InstitutionPanel`, descrito como "usadas em investimentos e financiamentos".
- [ ] **Passo 5 — ver passar.**
  ```powershell
  cd wealth-service; npx jest src/modules/wealth-feature-gate.test.ts; npm run test:integration; npm run typecheck; cd ..
  ```
  Esperado:
  - unitário: `12 passed`;
  - integração: a suíte inteira verde (as três jornadas atuais em PRO mais os 10 testes de `feature-gate.test.ts`);
  - `tsc` sem erro.
- [ ] **Passo 6 — commit.**
  ```powershell
  git add wealth-service/src/modules/investments/investment.routes.ts wealth-service/src/modules/financings/financing.routes.ts wealth-service/src/modules/institutions/institution.routes.ts wealth-service/src/modules/wealth-feature-gate.test.ts wealth-service/src/test/integration/feature-gate.test.ts
  git commit -m @'
  fix(wealth): patrimonio exclusivo dos planos pagos (bug 6)

  preHandler checkFeature(wealth_management) em investments, financings e
  institutions: FREE recebe 402, billing fora do ar responde 503. Testes
  unitarios com app.inject e de integracao com o billing no WireMock (FREE 402,
  PRO 200/201, 503 e uma consulta ao billing por requisicao).

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

## Bloco 4.3 — finwise-hub

> **Bloqueio obrigatório do `finwise-hub/CLAUDE.md`.** Antes da primeira edição deste bloco, o implementador lê, nesta ordem:
> 1. `finwise-hub/.agents/skills/react-query-hooks/SKILL.md`, para os hooks e a fronteira `api.ts`;
> 2. `finwise-hub/.agents/skills/page-development/SKILL.md`, para páginas e componentes;
> 3. `finwise-hub/.agents/skills/testing-workflow/SKILL.md`, para os testes Vitest;
> 4. o checklist `finwise-hub/.agents/checklists/pre-implementation.md`, executando cada item.
>
> Não edite nada antes disso. Regras que valem aqui:
> - Páginas não chamam `api.*`.
> - Textos novos são em pt-BR.
> - Não refatore o que não faz parte do bug.
> - Cada arquivo tocado sai com teste.

### Tarefa 4.3.1: helper `plan-gate` (402 = upgrade, sem retry)

**Files:**
- Create: `finwise-hub/src/test/lib/plan-gate.test.ts`
- Create: `finwise-hub/src/lib/plan-gate.ts`

**Interfaces:**
- Consumes: `ApiError` de `src/lib/api.ts`, com `status`.
- Produces:
  - `isUpgradeRequiredError(error: unknown): boolean`;
  - `retryUnlessUpgradeRequired(failureCount: number, error: unknown): boolean`, que nunca tenta de novo um 402 e, nos outros erros, repete o padrão do TanStack Query: até 3 tentativas.

- [ ] **Passo 0 — linha de base de cobertura.** Guarde os números para a comparação da Tarefa 4.4:
  ```powershell
  cd finwise-hub; npm.cmd run test:coverage; cd ..
  ```
  Anote a linha `All files` (`% Stmts` e `% Lines`) no relatório da tarefa.
- [ ] **Passo 1 — teste que falha.** Crie `finwise-hub/src/test/lib/plan-gate.test.ts`:
  ```ts
  import { describe, it, expect } from "vitest";
  import { ApiError } from "@/lib/api";
  import { isUpgradeRequiredError, retryUnlessUpgradeRequired } from "@/lib/plan-gate";

  describe("isUpgradeRequiredError", () => {
    it("reconhece o 402 da API (funcionalidade fora do plano)", () => {
      expect(isUpgradeRequiredError(new ApiError("Esta funcionalidade requer um plano superior.", 402, null))).toBe(true);
    });

    it("ignora outros status e erros que não vêm da API", () => {
      expect(isUpgradeRequiredError(new ApiError("Erro interno", 500, null))).toBe(false);
      expect(isUpgradeRequiredError(new Error("Falha de rede"))).toBe(false);
      expect(isUpgradeRequiredError(null)).toBe(false);
    });
  });

  describe("retryUnlessUpgradeRequired", () => {
    it("nunca tenta de novo um 402", () => {
      expect(retryUnlessUpgradeRequired(0, new ApiError("x", 402, null))).toBe(false);
    });

    it("tenta de novo os demais erros até 3 vezes, como o padrão do TanStack Query", () => {
      expect(retryUnlessUpgradeRequired(0, new Error("Falha de rede"))).toBe(true);
      expect(retryUnlessUpgradeRequired(2, new ApiError("Indisponível", 503, null))).toBe(true);
      expect(retryUnlessUpgradeRequired(3, new Error("Falha de rede"))).toBe(false);
    });
  });
  ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/lib/plan-gate.test.ts; cd ..
  ```
  Esperado: FAIL com `Failed to resolve import "@/lib/plan-gate"`.
- [ ] **Passo 3 — implementação mínima.** Crie `finwise-hub/src/lib/plan-gate.ts`:
  ```ts
  import { ApiError } from "@/lib/api";

  /** Status que o backend usa quando a funcionalidade não faz parte do plano do usuário. */
  const PAYMENT_REQUIRED = 402;
  /** Mesmo limite do retry padrão do TanStack Query. */
  const MAX_RETRIES = 3;

  export function isUpgradeRequiredError(error: unknown): boolean {
    return error instanceof ApiError && error.status === PAYMENT_REQUIRED;
  }

  /**
   * `retry` para queries de funcionalidade paga. Um 402 é permanente até o usuário trocar de
   * plano: tentar de novo só prende a tela em "carregando" por vários segundos, em vez de
   * mostrar o convite de upgrade. Os demais erros seguem o padrão (até 3 tentativas).
   */
  export function retryUnlessUpgradeRequired(failureCount: number, error: unknown): boolean {
    return !isUpgradeRequiredError(error) && failureCount < MAX_RETRIES;
  }
  ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/lib/plan-gate.test.ts; cd ..
  ```
  Esperado: `4 passed`.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/lib/plan-gate.ts finwise-hub/src/test/lib/plan-gate.test.ts
  git commit -m @'
  fix(finwise-hub): helper para 402 de plano sem retry (bug 6)

  isUpgradeRequiredError e retryUnlessUpgradeRequired, usados pelas telas de
  patrimonio para mostrar o convite de upgrade em vez de ficar carregando.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.3.2: componente `UpgradeRequiredCard`, extraído de `Analysis.tsx`

**Files:**
- Create: `finwise-hub/src/test/components/UpgradeRequiredCard.test.tsx`
- Create: `finwise-hub/src/components/UpgradeRequiredCard.tsx`
- Modify: `finwise-hub/src/pages/Analysis.tsx`, nas linhas 1-14 (imports), na linha 51 (`requiresUpgrade`) e nas linhas 71-93 (o card)

**Interfaces:**
- Consumes: `Card`, `CardContent` e `Button` do shadcn, `Link` do react-router e `Lock` do lucide.
- Produces: `<UpgradeRequiredCard title description compact? className? />`.
  - **Versão completa:** um `h2` com o título, a descrição e o link "Ver planos e fazer upgrade" para `/settings?tab=plan`.
  - **Versão compacta:** do tamanho de um `SummaryCard`, com o título, a descrição e o link "Ver planos".

- [ ] **Passo 1 — teste que falha.** Crie `finwise-hub/src/test/components/UpgradeRequiredCard.test.tsx`:
  ```tsx
  import { describe, it, expect } from "vitest";
  import type { ComponentProps } from "react";
  import { render, screen } from "@testing-library/react";
  import { MemoryRouter } from "react-router-dom";
  import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";

  function renderCard(props: Partial<ComponentProps<typeof UpgradeRequiredCard>> = {}) {
    return render(
      <MemoryRouter>
        <UpgradeRequiredCard
          title="Investimentos disponíveis nos planos pagos"
          description="Faça upgrade para cadastrar investimentos."
          {...props}
        />
      </MemoryRouter>,
    );
  }

  describe("UpgradeRequiredCard", () => {
    it("mostra título, descrição e o link para os planos", () => {
      renderCard();

      expect(screen.getByRole("heading", { name: "Investimentos disponíveis nos planos pagos" })).toBeInTheDocument();
      expect(screen.getByText("Faça upgrade para cadastrar investimentos.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ver planos e fazer upgrade" })).toHaveAttribute("href", "/settings?tab=plan");
    });

    it("na versão compacta vira um card de resumo com link curto", () => {
      renderCard({ compact: true, title: "Investimentos", description: "Disponível no plano Pro" });

      expect(screen.getByText("Investimentos")).toBeInTheDocument();
      expect(screen.getByText("Disponível no plano Pro")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
      expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    });
  });
  ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/components/UpgradeRequiredCard.test.tsx; cd ..
  ```
  Esperado: FAIL com `Failed to resolve import "@/components/UpgradeRequiredCard"`.
- [ ] **Passo 3 — implementação mínima.** Crie `finwise-hub/src/components/UpgradeRequiredCard.tsx`:
  ```tsx
  import { Link } from "react-router-dom";
  import { Lock } from "lucide-react";
  import { Button } from "@/components/ui/button";
  import { Card, CardContent } from "@/components/ui/card";
  import { cn } from "@/lib/utils";

  const UPGRADE_PATH = "/settings?tab=plan";

  interface UpgradeRequiredCardProps {
    title: string;
    description: string;
    /** Versão do tamanho de um card de resumo (Dashboard). */
    compact?: boolean;
    className?: string;
  }

  /**
   * Convite para upgrade exibido quando a API recusa uma funcionalidade paga com 402.
   * Entra no lugar do conteúdo que ficaria vazio ou zerado, para não fingir que o
   * usuário não tem dados.
   */
  export function UpgradeRequiredCard({ title, description, compact = false, className }: UpgradeRequiredCardProps) {
    if (compact) {
      return (
        <Card className={cn("border-primary/20", className)}>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-muted-foreground">{title}</span>
              <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                <Lock className="h-4 w-4 text-primary" />
              </div>
            </div>
            <p className="text-sm font-semibold text-foreground">{description}</p>
            <Link to={UPGRADE_PATH} className="mt-1 inline-block text-xs font-medium text-primary hover:underline">
              Ver planos
            </Link>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className={cn("border-primary/20", className)}>
        <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Lock className="h-6 w-6 text-primary" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-heading font-bold">{title}</h2>
            <p className="max-w-md text-sm text-muted-foreground">{description}</p>
          </div>
          <Button asChild>
            <Link to={UPGRADE_PATH}>Ver planos e fazer upgrade</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  ```
  Em `finwise-hub/src/pages/Analysis.tsx`:
  - Remova as linhas `import { ApiError } from "@/lib/api";`, `import { Link } from "react-router-dom";` e `import { Button } from "@/components/ui/button";`. `Link` e `Button` só eram usados no card, nas linhas 86-87.
  - Remova `, Lock` do import de `lucide-react` (linha 14).
  - Acrescente:
    ```tsx
    import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
    import { isUpgradeRequiredError } from "@/lib/plan-gate";
    ```
  - Troque `const requiresUpgrade = error instanceof ApiError && error.status === 402;` por:
    ```tsx
    const requiresUpgrade = isUpgradeRequiredError(error);
    ```
  - Troque o bloco `if (requiresUpgrade) { ... }` (linhas 71-93) por:
    ```tsx
    if (requiresUpgrade) {
      return (
        <AppLayout title="Análise Financeira" subtitle="Insights detalhados dos seus gastos e instituições">
          <UpgradeRequiredCard
            title="Análise disponível nos planos pagos"
            description="Esta funcionalidade requer um plano superior. Faça upgrade para desbloquear a Regra 50-30-20, SaaS Hunter, acurácia de orçamento e os gráficos de gastos."
          />
        </AppLayout>
      );
    }
    ```
- [ ] **Passo 4 — ver passar.** Os testes existentes do Analysis são a rede de segurança da extração: `Analysis.smoke.test.tsx:154-187` cobre o 402 e o "outro erro".
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/components/UpgradeRequiredCard.test.tsx src/test/pages/Analysis.smoke.test.tsx; npx.cmd eslint src/components/UpgradeRequiredCard.tsx src/pages/Analysis.tsx; cd ..
  ```
  Esperado: tudo verde, inclusive "mostra convite para upgrade quando a API recusa por falta do plano (402)", e o eslint sem erros nos dois arquivos.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/components/UpgradeRequiredCard.tsx finwise-hub/src/test/components/UpgradeRequiredCard.test.tsx finwise-hub/src/pages/Analysis.tsx
  git commit -m @'
  fix(finwise-hub): extrai UpgradeRequiredCard do Analysis (bug 6)

  Card de upgrade reutilizavel com titulo e descricao por props e versao
  compacta para os cards de resumo do Dashboard.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.3.3: hooks de patrimônio sem retry em 402

**Files:**
- Modify: `finwise-hub/src/test/hooks/useInvestments.test.tsx`, `finwise-hub/src/test/hooks/useFinancings.test.tsx`, `finwise-hub/src/test/hooks/useInstitutions.test.ts`
- Modify: `finwise-hub/src/hooks/useInvestments.ts`, `finwise-hub/src/hooks/useFinancings.ts`, `finwise-hub/src/hooks/useInstitutions.ts`

**Interfaces:**
- Consumes: `retryUnlessUpgradeRequired` (Tarefa 4.3.1).
- Produces: `useInvestments`, `useInvestmentsSummary`, `useFinancings`, `useFinancingsSummary` e `useInstitutions` chegam a `isError` já na primeira resposta 402, com `error instanceof ApiError`. Query keys, gating e endpoints não mudam.

- [ ] **Passo 1 — testes que falham.**

  **(a)** Em `finwise-hub/src/test/hooks/useInvestments.test.tsx`:
  - troque `import { api } from "@/lib/api";` por:
    ```tsx
    import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
    import { api, ApiError } from "@/lib/api";
    ```
  - troque o `vi.mock("@/lib/api", () => ({ ... }));` por:
    ```tsx
    vi.mock("@/lib/api", async () => {
      const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
      return {
        ApiError: actual.ApiError,
        api: {
          get: vi.fn(),
          post: vi.fn(),
          put: vi.fn(),
          delete: vi.fn(),
        },
      };
    });
    ```
  - acrescente ao fim do arquivo:
    ```tsx
    // QueryClient real (o createWrapper() desliga o retry) para pegar a configuração do hook:
    // com o retry padrão, um 402 prende a query em "carregando" e a página nunca mostra o
    // convite de upgrade.
    function realQueryClientWrapper() {
      const queryClient = new QueryClient();
      return function Wrapper({ children }: { children: React.ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
      };
    }

    describe("hooks de investimentos — não tentam de novo um 402 (patrimônio é do plano pago)", () => {
      it.each([
        ["useInvestments", () => useInvestments()],
        ["useInvestmentsSummary", () => useInvestmentsSummary()],
      ])("%s se resolve como erro após a primeira falha", async (_name, useHook) => {
        vi.mocked(api.get).mockRejectedValue(
          new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
        );

        const { result } = renderHook(useHook, { wrapper: realQueryClientWrapper() });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBeInstanceOf(ApiError);
      });
    });
    ```

  **(b)** Em `finwise-hub/src/test/hooks/useFinancings.test.tsx`, as mesmas três mudanças, com o `describe` final assim:
  ```tsx
  function realQueryClientWrapper() {
    const queryClient = new QueryClient();
    return function Wrapper({ children }: { children: React.ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    };
  }

  describe("hooks de financiamentos — não tentam de novo um 402 (patrimônio é do plano pago)", () => {
    it.each([
      ["useFinancings", () => useFinancings()],
      ["useFinancingsSummary", () => useFinancingsSummary()],
    ])("%s se resolve como erro após a primeira falha", async (_name, useHook) => {
      vi.mocked(api.get).mockRejectedValue(
        new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
      );

      const { result } = renderHook(useHook, { wrapper: realQueryClientWrapper() });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
      expect(result.current.error).toBeInstanceOf(ApiError);
    });
  });
  ```

  **(c)** Em `finwise-hub/src/test/hooks/useInstitutions.test.ts` (arquivo `.ts`, sem JSX):
  - troque `import { api } from "@/lib/api";` por:
    ```ts
    import { createElement, type ReactNode } from "react";
    import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
    import { api, ApiError } from "@/lib/api";
    ```
  - troque o `vi.mock("@/lib/api", ...)` por:
    ```ts
    vi.mock("@/lib/api", async () => {
      const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
      return {
        ApiError: actual.ApiError,
        api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
      };
    });
    ```
  - acrescente ao fim:
    ```ts
    function realQueryClientWrapper() {
      const queryClient = new QueryClient();
      return function Wrapper({ children }: { children: ReactNode }) {
        return createElement(QueryClientProvider, { client: queryClient }, children);
      };
    }

    describe("useInstitutions — não tenta de novo um 402 (instituições são do plano pago)", () => {
      it("se resolve como erro após a primeira falha", async () => {
        vi.mocked(api.get).mockRejectedValue(
          new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
        );

        const { result } = renderHook(() => useInstitutions(), { wrapper: realQueryClientWrapper() });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBeInstanceOf(ApiError);
      });
    });
    ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/hooks/useInvestments.test.tsx src/test/hooks/useFinancings.test.tsx src/test/hooks/useInstitutions.test.ts; cd ..
  ```
  Esperado: os 5 casos novos falham no `waitFor`, com `expected false to be true`. O retry padrão espera 1 s antes da segunda tentativa, e o `waitFor` desiste em 1 s. Os testes antigos continuam verdes.
- [ ] **Passo 3 — implementação mínima.**
  - Em `finwise-hub/src/hooks/useInvestments.ts`:
    - acrescente `import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";`;
    - no `useQuery` de `useInvestments`, depois de `enabled: !!user,`, acrescente:
      ```ts
      // Patrimônio é do plano pago: o 402 é permanente até o upgrade (ver plan-gate.ts).
      retry: retryUnlessUpgradeRequired,
      ```
    - no `useQuery` de `useInvestmentsSummary`, depois de `enabled: !!user,`, acrescente `retry: retryUnlessUpgradeRequired,`.
  - Em `finwise-hub/src/hooks/useFinancings.ts`, a mesma importação, e o mesmo comentário com `retry: retryUnlessUpgradeRequired,` em `useFinancings` e em `useFinancingsSummary`.
  - Em `finwise-hub/src/hooks/useInstitutions.ts`:
    - acrescente `import { retryUnlessUpgradeRequired } from '@/lib/plan-gate';`;
    - troque o `useInstitutions` por:
      ```ts
      export function useInstitutions() {
        const { user } = useAuth();
        return useQuery({
          queryKey: ['institutions', user?.id],
          queryFn: () => api.get<Institution[]>('/institutions'),
          enabled: !!user,
          // Instituições só servem a investimentos e financiamentos, do plano pago: sem retry no 402.
          retry: retryUnlessUpgradeRequired,
        });
      }
      ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/hooks/useInvestments.test.tsx src/test/hooks/useFinancings.test.tsx src/test/hooks/useInstitutions.test.ts; npx.cmd eslint src/hooks/useInvestments.ts src/hooks/useFinancings.ts src/hooks/useInstitutions.ts; cd ..
  ```
  Esperado: tudo verde e o eslint sem erros.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/hooks/useInvestments.ts finwise-hub/src/hooks/useFinancings.ts finwise-hub/src/hooks/useInstitutions.ts finwise-hub/src/test/hooks/useInvestments.test.tsx finwise-hub/src/test/hooks/useFinancings.test.tsx finwise-hub/src/test/hooks/useInstitutions.test.ts
  git commit -m @'
  fix(finwise-hub): hooks de patrimonio sem retry em 402 (bug 6)

  useInvestments, useInvestmentsSummary, useFinancings, useFinancingsSummary e
  useInstitutions resolvem o 402 na primeira resposta, como useAnalyticsOverview.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.3.4: telas de Investimentos e Financiamentos com convite de upgrade

**Files:**
- Modify: `finwise-hub/src/test/pages/Investments.smoke.test.tsx`, `finwise-hub/src/test/pages/Financings.smoke.test.tsx`
- Modify: `finwise-hub/src/pages/Investments.tsx`, nas linhas 69-70 (hooks) e 209-211 (antes do `return`)
- Modify: `finwise-hub/src/pages/Financings.tsx`, nas linhas 83-84 (hooks) e 180-182 (antes do `return`)

**Interfaces:**
- Consumes: `isUpgradeRequiredError` e `UpgradeRequiredCard`, e o `error` de `useInvestments`/`useInvestmentsSummary` e de `useFinancings`/`useFinancingsSummary`.
- Produces: quando a lista ou o resumo responde 402, a página mostra só o `UpgradeRequiredCard` dentro do `AppLayout`, sem a lista, os cards de resumo e o botão de novo item.

- [ ] **Passo 1 — testes que falham.**
  - Em `finwise-hub/src/test/pages/Investments.smoke.test.tsx`:
    - acrescente `import { ApiError } from "@/lib/api";` aos imports;
    - acrescente dentro do `describe("Investments page — smoke tests", ...)`:
      ```tsx
      it("mostra o convite de upgrade quando o plano não inclui patrimônio (402)", () => {
        const upgrade = {
          data: undefined,
          isLoading: false,
          isError: true,
          error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
        } as any;
        vi.mocked(useInvestments).mockReturnValue(upgrade);
        vi.mocked(useInvestmentsSummary).mockReturnValue(upgrade);

        render(<MemoryRouter><Investments /></MemoryRouter>);

        expect(screen.getByText(/investimentos disponíveis nos planos pagos/i)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /ver planos e fazer upgrade/i })).toHaveAttribute("href", "/settings?tab=plan");
        expect(screen.queryByText("Tesouro Direto")).not.toBeInTheDocument();
      });

      it("não mostra o convite de upgrade para outros erros", () => {
        vi.mocked(useInvestments).mockReturnValue({
          data: undefined,
          isLoading: false,
          isError: true,
          error: new ApiError("Erro interno", 500, null),
        } as any);

        render(<MemoryRouter><Investments /></MemoryRouter>);

        expect(screen.queryByText(/disponíveis nos planos pagos/i)).not.toBeInTheDocument();
      });
      ```
  - Em `finwise-hub/src/test/pages/Financings.smoke.test.tsx`:
    - acrescente `import { ApiError } from "@/lib/api";`;
    - acrescente dentro do `describe("Financings page — smoke tests", ...)`:
      ```tsx
      it("mostra o convite de upgrade quando o plano não inclui patrimônio (402)", () => {
        const upgrade = {
          data: undefined,
          isLoading: false,
          isError: true,
          error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
        } as any;
        vi.mocked(useFinancings).mockReturnValue(upgrade);
        vi.mocked(useFinancingsSummary).mockReturnValue(upgrade);

        render(<MemoryRouter><Financings /></MemoryRouter>);

        expect(screen.getByText(/financiamentos disponíveis nos planos pagos/i)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /ver planos e fazer upgrade/i })).toHaveAttribute("href", "/settings?tab=plan");
        expect(screen.queryByText("Financiamento Carro")).not.toBeInTheDocument();
      });

      it("não mostra o convite de upgrade para outros erros", () => {
        vi.mocked(useFinancingsSummary).mockReturnValue({
          data: undefined,
          isLoading: false,
          isError: true,
          error: new ApiError("Erro interno", 500, null),
        } as any);

        render(<MemoryRouter><Financings /></MemoryRouter>);

        expect(screen.queryByText(/disponíveis nos planos pagos/i)).not.toBeInTheDocument();
      });
      ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/pages/Investments.smoke.test.tsx src/test/pages/Financings.smoke.test.tsx; cd ..
  ```
  Esperado:
  - Os 2 casos "mostra o convite" falham com `Unable to find an element with the text: /investimentos disponíveis nos planos pagos/i` e `/financiamentos .../i`.
  - Os casos "outros erros" passam, porque hoje nada é exibido.
- [ ] **Passo 3 — implementação mínima.**

  **Investments.tsx:**
  - Acrescente aos imports:
    ```tsx
    import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
    import { isUpgradeRequiredError } from "@/lib/plan-gate";
    ```
  - Troque as linhas 69-70 por:
    ```tsx
    const { data: investmentsResponse, isLoading, error: investmentsError } = useInvestments(page, limit);
    const { data: summary, isLoading: summaryLoading, error: summaryError } = useInvestmentsSummary();
    ```
  - Imediatamente antes do `return (` principal, que abre `<AppLayout title="Investimentos"` na linha 211 depois de `const COLORS = [...]`, acrescente o trecho abaixo. Ele fica depois de todos os hooks, então respeita as regras de hooks.
    ```tsx
    // Patrimônio é do plano pago: o wealth-service responde 402 para o FREE. Sem isto a
    // tela mostrava a carteira zerada como se o usuário não tivesse investimentos.
    const requiresUpgrade = isUpgradeRequiredError(investmentsError) || isUpgradeRequiredError(summaryError);

    if (requiresUpgrade) {
      return (
        <AppLayout title="Investimentos" subtitle="Gerencie seus investimentos e acompanhe a evolução">
          <UpgradeRequiredCard
            title="Investimentos disponíveis nos planos pagos"
            description="Esta funcionalidade requer um plano superior. Faça upgrade para cadastrar investimentos, acompanhar a rentabilidade e ver a distribuição da sua carteira."
          />
        </AppLayout>
      );
    }
    ```

  **Financings.tsx:**
  - Os mesmos dois imports.
  - Troque as linhas 83-84 por:
    ```tsx
    const { data: financingsResponse, isLoading, error: financingsError } = useFinancings(page, limit);
    const { data: summary, isLoading: summaryLoading, error: summaryError } = useFinancingsSummary();
    ```
  - Imediatamente antes do `return (` que abre `<AppLayout title="Financiamentos"` (linha 182, depois de `handleDelete`), acrescente:
    ```tsx
    // Patrimônio é do plano pago: o wealth-service responde 402 para o FREE. Sem isto a
    // tela mostrava a lista vazia como se o usuário não tivesse financiamentos.
    const requiresUpgrade = isUpgradeRequiredError(financingsError) || isUpgradeRequiredError(summaryError);

    if (requiresUpgrade) {
      return (
        <AppLayout title="Financiamentos" subtitle="Gerencie suas dívidas e acompanhe o progresso">
          <UpgradeRequiredCard
            title="Financiamentos disponíveis nos planos pagos"
            description="Esta funcionalidade requer um plano superior. Faça upgrade para cadastrar financiamentos, registrar o pagamento das parcelas e acompanhar o saldo devedor."
          />
        </AppLayout>
      );
    }
    ```
- [ ] **Passo 4 — ver passar.** Inclui as suítes de comportamento e de visão familiar das mesmas páginas, para não regredir.
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/pages/Investments.smoke.test.tsx src/test/pages/Financings.smoke.test.tsx src/test/pages/Investments.behavior.test.tsx src/test/pages/Financings.behavior.test.tsx src/test/pages/FamilyScope.pages.test.tsx; npx.cmd eslint src/pages/Investments.tsx src/pages/Financings.tsx; cd ..
  ```
  Esperado: tudo verde e o eslint sem erros novos.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/pages/Investments.tsx finwise-hub/src/pages/Financings.tsx finwise-hub/src/test/pages/Investments.smoke.test.tsx finwise-hub/src/test/pages/Financings.smoke.test.tsx
  git commit -m @'
  fix(finwise-hub): convite de upgrade em Investimentos e Financiamentos (bug 6)

  Com 402 do wealth-service a pagina mostra o UpgradeRequiredCard em vez da
  carteira vazia.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.3.5: `InstitutionPanel` com convite de upgrade

**Files:**
- Modify: `finwise-hub/src/test/components/settings/PersonalizacaoTab.test.tsx`
- Modify: `finwise-hub/src/components/settings/InstitutionPanel.tsx`, na linha 44 (hook) e na linha 139 (antes de `const isInstPending`)

**Interfaces:**
- Consumes: `isUpgradeRequiredError`, `UpgradeRequiredCard` e o `error` de `useInstitutions`.
- Produces: com 402, o painel de instituições mostra só o convite, sem a lista e sem o botão "Nova instituição". O painel de categorias continua igual.

- [ ] **Passo 1 — teste que falha.** Em `finwise-hub/src/test/components/settings/PersonalizacaoTab.test.tsx`:
  - acrescente aos imports do topo:
    ```tsx
    import { MemoryRouter } from "react-router-dom";
    import { ApiError } from "@/lib/api";
    ```
  - acrescente dentro do `describe("PersonalizacaoTab", ...)`:
    ```tsx
    it("mostra o convite de upgrade no lugar das instituições quando o plano não inclui patrimônio (402)", () => {
      vi.mocked(useInstitutions).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
      } as any);

      render(<MemoryRouter><PersonalizacaoTab /></MemoryRouter>);

      expect(screen.getByText(/instituições disponíveis nos planos pagos/i)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /ver planos e fazer upgrade/i })).toHaveAttribute("href", "/settings?tab=plan");
      expect(screen.queryByRole("button", { name: /Nova instituição/i })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Nova categoria/i })).toBeInTheDocument();
    });
    ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/components/settings/PersonalizacaoTab.test.tsx; cd ..
  ```
  Esperado: o caso novo falha com `Unable to find an element with the text: /instituições disponíveis nos planos pagos/i`.
- [ ] **Passo 3 — implementação mínima.** Em `finwise-hub/src/components/settings/InstitutionPanel.tsx`:
  - acrescente aos imports:
    ```tsx
    import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
    import { isUpgradeRequiredError } from "@/lib/plan-gate";
    ```
  - troque `const { data: institutions = [], isLoading } = useInstitutions();` por:
    ```tsx
    const { data: institutions = [], isLoading, error } = useInstitutions();
    ```
  - imediatamente antes de `const isInstPending = createInstitution.isPending || updateInstitution.isPending;` (depois de todos os hooks e handlers), acrescente:
    ```tsx
    // Instituições só servem a investimentos e financiamentos, do plano pago. Com o 402 do
    // wealth-service a lista ficaria vazia como se nada tivesse sido cadastrado.
    if (isUpgradeRequiredError(error)) {
      return (
        <UpgradeRequiredCard
          title="Instituições disponíveis nos planos pagos"
          description="As instituições organizam seus investimentos e financiamentos, que fazem parte dos planos pagos. Faça upgrade para cadastrá-las."
        />
      );
    }
    ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/components/settings/PersonalizacaoTab.test.tsx src/test/pages/Settings.smoke.test.tsx src/test/pages/Settings.notifications.test.tsx src/test/pages/Settings.privacy.test.tsx; npx.cmd eslint src/components/settings/InstitutionPanel.tsx; cd ..
  ```
  Esperado: tudo verde e o eslint sem erros.

  `Settings.notifications` e `Settings.privacy` mockam `@/lib/api` sem `ApiError`. Hoje eles não renderizam a aba Personalização: o Radix desmonta a aba inativa. Se algum falhar com `No "ApiError" export is defined on the "@/lib/api" mock`, troque o `vi.mock("@/lib/api", () => ({...}))` desse arquivo pela forma usada na Tarefa 4.3.3: `async () => { const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api"); return { ApiError: actual.ApiError, api: {...os mesmos vi.fn()...} }; }`. Inclua esse arquivo no commit.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/components/settings/InstitutionPanel.tsx finwise-hub/src/test/components/settings/PersonalizacaoTab.test.tsx
  git commit -m @'
  fix(finwise-hub): convite de upgrade no painel de instituicoes (bug 6)

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

### Tarefa 4.3.6: cards de patrimônio do Dashboard

**Files:**
- Modify: `finwise-hub/src/test/pages/Dashboard.smoke.test.tsx`
- Modify: `finwise-hub/src/pages/Dashboard.tsx`, nos imports, nas linhas 150-151 (hooks) e nos três `SummaryCard` de patrimônio (linhas ~192-215)

**Interfaces:**
- Consumes: o `error` de `useInvestmentsSummary` e `useFinancingsSummary`, mais `isUpgradeRequiredError` e `UpgradeRequiredCard compact`.
- Produces: com 402 em qualquer um dos dois resumos, os cards "Investimentos", "Dívidas Totais" e "Patrimônio Líquido" viram cards compactos com "Disponível no plano Pro" e o link "Ver planos", em vez de R$ 0,00. O Patrimônio Líquido entra junto, porque é "Saldo + Invest - Dívidas" e sairia distorcido. Os outros cards não mudam.

- [ ] **Passo 1 — teste que falha.** Em `finwise-hub/src/test/pages/Dashboard.smoke.test.tsx`:
  - acrescente `import { ApiError } from "@/lib/api";` aos imports;
  - acrescente dentro do `describe("Dashboard page — smoke tests", ...)`:
    ```tsx
    it("mostra 'Disponível no plano Pro' nos cards de patrimônio quando o plano não inclui (402)", () => {
      const locked = {
        data: undefined,
        isLoading: false,
        isError: true,
        error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
      } as any;
      vi.mocked(useInvestmentsSummary).mockReturnValue(locked);
      vi.mocked(useFinancingsSummary).mockReturnValue(locked);

      render(<MemoryRouter><Dashboard /></MemoryRouter>);

      expect(screen.getAllByText("Disponível no plano Pro")).toHaveLength(3);
      const links = screen.getAllByRole("link", { name: "Ver planos" });
      expect(links).toHaveLength(3);
      links.forEach((link) => expect(link).toHaveAttribute("href", "/settings?tab=plan"));
      expect(screen.queryByText("Saldo + Invest - Dívidas")).not.toBeInTheDocument();
      expect(screen.getByText("Saldo em Conta")).toBeInTheDocument();
    });

    it("mantém os valores de patrimônio quando o plano inclui a feature", () => {
      render(<MemoryRouter><Dashboard /></MemoryRouter>);

      expect(screen.queryByText("Disponível no plano Pro")).not.toBeInTheDocument();
      expect(screen.getByText("Saldo + Invest - Dívidas")).toBeInTheDocument();
    });
    ```
- [ ] **Passo 2 — ver falhar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/pages/Dashboard.smoke.test.tsx; cd ..
  ```
  Esperado:
  - O caso 402 falha com `Unable to find an element with the text: Disponível no plano Pro`.
  - O caso "mantém os valores" passa.
- [ ] **Passo 3 — implementação mínima.** Em `finwise-hub/src/pages/Dashboard.tsx`:
  - acrescente aos imports:
    ```tsx
    import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
    import { isUpgradeRequiredError } from "@/lib/plan-gate";
    ```
  - acrescente abaixo da `interface Insight { ... }`:
    ```tsx
    const WEALTH_LOCKED_TEXT = "Disponível no plano Pro";
    ```
  - troque as linhas 150-151 por:
    ```tsx
    const { data: investmentsSummary, isLoading: invLoading, error: invError } = useInvestmentsSummary();
    const { data: financingsSummary, isLoading: finLoading, error: finError } = useFinancingsSummary();
    ```
  - logo depois de `const netWorth = balance + investedAmount - debtAmount;`, acrescente:
    ```tsx
    // Investimentos e financiamentos são do plano pago (402 no wealth-service). Sem isto os
    // cards mostravam R$ 0,00, como se o usuário não tivesse patrimônio nem dívidas.
    const wealthLocked = isUpgradeRequiredError(invError) || isUpgradeRequiredError(finError);
    ```
  - no grid de cards, troque os três `<SummaryCard>` consecutivos "Investimentos", "Dívidas Totais" e "Patrimônio Líquido", que ficam entre o card "Saldo em Conta" e o "Saldo em Contas Bancárias", por:
    ```tsx
            {wealthLocked ? (
              <>
                <UpgradeRequiredCard compact title="Investimentos" description={WEALTH_LOCKED_TEXT} />
                <UpgradeRequiredCard compact title="Dívidas Totais" description={WEALTH_LOCKED_TEXT} />
                <UpgradeRequiredCard compact title="Patrimônio Líquido" description={WEALTH_LOCKED_TEXT} />
              </>
            ) : (
              <>
                <SummaryCard
                  title="Investimentos"
                  value={formatCurrency(investedAmount)}
                  change={investmentsSummary?.returnPercentage ? `${investmentsSummary.returnPercentage.toFixed(1)}% rendimento` : "Total alocado"}
                  changeType="positive"
                  icon={TrendingUp}
                  loading={loading}
                />
                <SummaryCard
                  title="Dívidas Totais"
                  value={formatCurrency(debtAmount)}
                  change={financingsSummary?.totalMonthlyPayment ? `${formatCurrency(financingsSummary.totalMonthlyPayment)}/mês` : "Saldo devedor"}
                  changeType="negative"
                  icon={Building2}
                  loading={loading}
                />
                <SummaryCard
                  title="Patrimônio Líquido"
                  value={formatCurrency(netWorth)}
                  change="Saldo + Invest - Dívidas"
                  changeType="positive"
                  icon={Sparkles}
                  loading={loading}
                />
              </>
            )}
    ```
- [ ] **Passo 4 — ver passar.**
  ```powershell
  cd finwise-hub; npx.cmd vitest run src/test/pages/Dashboard.smoke.test.tsx; npx.cmd eslint src/pages/Dashboard.tsx; cd ..
  ```
  Esperado: tudo verde e o eslint sem erros novos.
- [ ] **Passo 5 — commit.**
  ```powershell
  git add finwise-hub/src/pages/Dashboard.tsx finwise-hub/src/test/pages/Dashboard.smoke.test.tsx
  git commit -m @'
  fix(finwise-hub): cards de patrimonio do Dashboard pedem upgrade no FREE (bug 6)

  Investimentos, Dividas Totais e Patrimonio Liquido mostram "Disponivel no
  plano Pro" com link para os planos em vez de R$ 0,00 quando o wealth responde 402.

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  '@
  ```

---

## Bloco 4.4 — verificação

### Tarefa 4.4: verificação da Fase 4

**Files:** nenhum arquivo muda. Se algum passo falhar, volte à tarefa responsável e corrija lá, com um novo commit.

**Interfaces:**
- Consumes: tudo das Tarefas 4.1.1 a 4.3.6, o stack de dev em Podman (`docker/docker-compose.yml`, com Postgres em `localhost:5432`, Redis `financas-redis` e gateway em `:9000`) e o `billing-service/.env` com `PAYMENTS_ENABLED=false`.
- Produces: evidência de que o bug 6 está corrigido. O teste E2E `@bug` 6 fica verde, mas a tag só é removida na Fase 6.

- [ ] **Passo 1 — billing: cobertura, integração e tipos.**
  ```powershell
  cd billing-service; npm run typecheck; npm run test:coverage; npm run test:integration; cd ..
  ```
  Esperado: `tsc` sem erro. Na cobertura, `All files` ≥ 90% em statements, branches, functions e lines, como exige o `jest.config.js`. Integração inteira verde, inclusive `wealth-management-feature.test.ts`.
- [ ] **Passo 2 — core-finance (cópia de chaves).**
  ```powershell
  cd core-finance-service; npm run typecheck; npm test; cd ..
  ```
  Esperado: sem erro de tipo e unitários verdes.
- [ ] **Passo 3 — wealth: cobertura, integração e tipos.**
  ```powershell
  cd wealth-service; npm run typecheck; npm run test:coverage; npm run test:integration; cd ..
  ```
  Esperado: `tsc` sem erro. Na cobertura, `All files` ≥ 90% em statements, functions e lines, com `check-feature.ts`, `billing-service.client.ts` e `feature-keys.ts` a 100%. Integração verde.
- [ ] **Passo 4 — finwise-hub: cobertura, lint dos arquivos tocados e build.**
  ```powershell
  cd finwise-hub
  npm.cmd run test:coverage
  npx.cmd eslint src/lib/plan-gate.ts src/components/UpgradeRequiredCard.tsx src/pages/Analysis.tsx src/pages/Investments.tsx src/pages/Financings.tsx src/pages/Dashboard.tsx src/components/settings/InstitutionPanel.tsx src/hooks/useInvestments.ts src/hooks/useFinancings.ts src/hooks/useInstitutions.ts
  npm.cmd run build
  cd ..
  ```
  Esperado:
  - todos os testes verdes;
  - os thresholds do `vitest.config.ts` passam;
  - a linha `All files` em `% Stmts` e `% Lines` fica ≥ a linha de base da Tarefa 4.3.1;
  - no relatório, `plan-gate.ts`, `UpgradeRequiredCard.tsx`, `useInvestments.ts`, `useFinancings.ts` e `useInstitutions.ts` ficam ≥ 90% em statements e lines, e as linhas novas de `Investments.tsx`, `Financings.tsx`, `InstitutionPanel.tsx`, `Dashboard.tsx` e `Analysis.tsx` aparecem cobertas (ver ⚠️ Conflito, item 3);
  - eslint sem erros;
  - build ok.
- [ ] **Passo 5 — lint da raiz.**
  ```powershell
  npm run lint
  ```
  Esperado: sem erros novos nos arquivos de `billing-service/`, `core-finance-service/` e `wealth-service/` tocados nesta fase.
- [ ] **Passo 6 — aplicar a migration no banco de dev.** O container de release roda só `node build/server.js`: ele não aplica migrations sozinho, e o seed nunca roda no deploy. Aplique a partir do host, com o Postgres do stack em `localhost:5432`:
  ```powershell
  cd billing-service
  $env:DATABASE_URL='postgresql://postgres:postgres@localhost:5432/billing_db'
  npx prisma migrate status
  npx prisma migrate deploy
  Remove-Item Env:DATABASE_URL
  cd ..
  podman exec financas-postgres psql -U postgres -d billing_db -c "SELECT p.type, f.key, pf.\"limit\" FROM plan_features pf JOIN plans p ON p.id = pf.plan_id JOIN features f ON f.id = pf.feature_id WHERE f.key = 'wealth_management' ORDER BY p.type;"
  ```
  Esperado:
  - `migrate status` lista `20260925000000_add_wealth_management_feature` como pendente. Se aparecer drift ou uma migration com falha, **pare** e investigue antes do `deploy`. Não use `migrate reset`.
  - `deploy` aplica 1 migration.
  - O `SELECT` devolve 2 linhas, `FAMILY | wealth_management |` e `PRO | wealth_management |`, com `limit` vazio.

  Alternativa equivalente, depois do Passo 7 e com a imagem nova, que já contém a pasta da migration: `podman exec billing-service npx prisma migrate deploy`. É o mesmo comando que o `scripts/deploy-remote.sh:128` roda em produção.
- [ ] **Passo 7 — limpar o cache de features do billing e recriar os containers.** O billing guarda o snapshot de cada usuário por 300 s na chave `subscription:<userId>`, e usuários PRO já existentes não veriam a feature nova até o TTL vencer.
  ```powershell
  podman exec financas-redis sh -c "redis-cli --scan --pattern 'subscription:*' | xargs -r redis-cli del"

  $env:E2E_NODE_ENV='integration-test'
  podman compose -f billing-service/docker-compose.yml up -d --build --force-recreate
  podman exec billing-service printenv NODE_ENV
  Remove-Item Env:E2E_NODE_ENV

  podman compose -f wealth-service/docker-compose.yml up -d --build --force-recreate
  podman exec wealth-service printenv NODE_ENV
  ```
  Esperado:
  - o primeiro `printenv` mostra `integration-test`;
  - o segundo mostra `production`, porque o compose do wealth fixa `NODE_ENV: production` e não aceita `E2E_NODE_ENV`;
  - `podman ps` mostra os dois `healthy`.

  Se o `--build` falhar com `EAI_AGAIN registry.npmjs.org`, repita o comando (Fase 0 e `e2e/README.md`, passo 5).
- [ ] **Passo 8 — E2E de patrimônio.**
  ```powershell
  cd e2e
  $env:E2E_SEM_PAGAMENTO='1'
  npx playwright test patrimonio
  Remove-Item Env:E2E_SEM_PAGAMENTO
  cd ..
  ```
  Esperado: `4 passed`.
  - "FREE nao acessa investimentos e financiamentos (bug 6)" verde, com os dois soft asserts em 402.
  - "instituicoes e produtos", "investimentos e resumo" e "financiamento com parcela paga" verdes. Os três ativam o trial PRO por `ativarTrialPro`, que agora recebe `wealth_management` do billing.
- [ ] **Passo 9 — verificação manual no navegador.** Suba o front do worktree com `cd finwise-hub; npm.cmd run dev` e abra `http://localhost:8080` (API em `VITE_API_URL=http://localhost:9000`).
  1. **Usuário FREE:** cadastre uma conta nova, com e-mail inédito.
     - **Dashboard:** os cards "Investimentos", "Dívidas Totais" e "Patrimônio Líquido" mostram "Disponível no plano Pro" com o link "Ver planos". Os cards de saldo e de metas continuam normais.
     - **Menu Investimentos:** aparece o card "Investimentos disponíveis nos planos pagos" com o botão "Ver planos e fazer upgrade", que leva a `/settings?tab=plan`.
     - **Menu Financiamentos:** aparece o card equivalente.
     - **Configurações → Personalização:** o bloco Instituições mostra "Instituições disponíveis nos planos pagos" e o bloco Categorias segue funcional.
     - **DevTools → Network:** cada `GET /investments*`, `/financings*` e `/institutions` aparece **uma vez**, com status 402. Não há retry, e a tela não fica presa em "carregando".
  2. **Usuário PRO:** com o mesmo usuário, ative o trial ou troque para o PRO em Configurações → Plano. Com `PAYMENTS_ENABLED=false`, a troca é direta. Recarregue a página.
     - Os cards do Dashboard voltam a mostrar valores.
     - Investimentos e Financiamentos abrem normalmente. Cadastre um investimento e veja que ele aparece na lista e no resumo.
     - Instituições permite "Nova instituição".
     - O acesso vale na hora, sem esperar cache, porque o wealth consulta o billing a cada requisição.
  3. Registre no relatório final: o resultado de cada item, os números de cobertura dos Passos 1, 3 e 4 e a saída do Passo 8.

---

### Notas para o implementador

- **Ordem:** 4.1.1 → 4.1.2 → 4.2.1 → 4.2.2 → 4.2.3 → 4.2.4 → 4.3.1 → … → 4.3.6 → 4.4.
  - O bloco 4.3 não depende do 4.2 para os testes unitários. Mesmo assim, siga a ordem para que a verificação ao vivo da 4.4 faça sentido.
  - A 4.2.4 depende da 4.2.3: os helpers e o WireMock precisam existir.
- **Fora do escopo desta fase (registrar, não corrigir):** as features `accounts_active` e `goals_active` existem só no `seed.ts` e não em nenhuma migration do billing. Um banco criado só com `migrate deploy` não as tem. É o mesmo problema que esta fase evita para `wealth_management`. Vale um item no relatório da fase.
- **Ciclo de vida do Fastify:** o `preHandler` roda depois da validação. Um FREE que manda corpo inválido recebe 400, e não 402. Isso é intencional e espelha o core-finance.
- **Testes `@bug`:** a tag `@bug` do teste de `patrimonio.spec.ts` e a linha do bug 6 no `e2e/README.md` só mudam na Fase 6.
