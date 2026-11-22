import { categoriaComSubcategoria, criarInstituicao, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api } from '../lib/sessao';
import { pagarCheckout } from '../lib/stripe-checkout';
import { assinaturaDoCliente, cancelarAgora } from '../lib/stripe-api';
import { expect, test } from '../lib/test';

test(
  'jornada principal: cadastro, upgrade PRO pelo Stripe, uso e cancelamento',
  { tag: '@bug', annotation: { type: 'bug', description: '1: invoice.paid ignorado no Stripe real' } },
  async ({ novaSessao, page }) => {
    const suave = expect.configure({ soft: true });
    const s = await novaSessao();
    const statusDoOverview = async () => (await api.get(s, '/analytics/overview')).status();

    await test.step('ambiente com pagamentos pelo Stripe', async () => {
      const configuracao = await lerJson(await s.request.get('/billing/config'), 200);
      expect(configuracao, 'billing-service precisa de PAYMENTS_ENABLED=true e PAYMENT_PROVIDER=stripe').toMatchObject({
        paymentsEnabled: true,
        provider: 'stripe',
      });
    });

    await test.step('cadastro chega como FREE, com e-mail de boas-vindas', async () => {
      const me = await lerJson<{ currentPlan: { effectivePlanType: string } }>(await api.get(s, '/auth/me'), 200);
      expect(me.currentPlan.effectivePlanType).toBe('FREE');
      await expect.poll(() => assuntosRecebidos(s.email), { timeout: 20_000 }).toContain('Bem-vindo(a) ao FinWise!');
    });

    await test.step('FREE: analytics avancado bloqueado', async () => {
      expect(await statusDoOverview()).toBe(402);
    });

    await test.step('paga o PRO no Checkout do Stripe', async () => {
      const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
        await api.post(s, '/subscriptions/checkout', { planType: 'PRO' }),
        201,
      );
      expect(checkoutUrl).toMatch(/^https:\/\/checkout\.stripe\.com\//);
      expect(checkoutUrl).toContain('cs_test_');
      await pagarCheckout(page, checkoutUrl, s.email);
      await esperarPlano(s, 'PRO');
    });

    await test.step('PRO: analytics avancado liberado', async () => {
      await expect.poll(statusDoOverview, { timeout: 30_000 }).toBe(200);
    });

    await test.step('fatura paga e e-mail de pagamento confirmado (bug 1)', async () => {
      await suave
        .poll(
          async () =>
            (await lerJson<{ status: string }[]>(await api.get(s, '/subscriptions/me/invoices'), 200)).map((f) => f.status),
          { timeout: 30_000, message: 'invoice.paid nao gerou fatura' },
        )
        .toEqual(['PAID']);
      await suave
        .poll(() => assuntosRecebidos(s.email), {
          timeout: 30_000,
          message: 'bug 1: invoice.paid ignorado, e-mail de pagamento confirmado nao chegou',
        })
        .toContain('Pagamento confirmado — FinWise');
    });

    await test.step('usa conta, transacao, orcamento e meta', async () => {
      const conta = await lerJson<{ id: string }>(await api.post(s, '/accounts', { name: 'Conta Corrente E2E', institutionId: await criarInstituicao(s) }), 201);
      const categoria = await categoriaComSubcategoria(s);
      const transacao = await lerJson<{ id: string }>(
        await api.post(s, '/transactions', {
          description: 'Mercado E2E',
          amount: 150.5,
          type: 'expense',
          ...categoria,
          accountId: conta.id,
          transactionDate: hoje(),
        }),
        201,
      );
      const lista = await lerJson<{ data: { id: string }[] }>(await api.get(s, '/transactions', { search: 'Mercado E2E' }), 200);
      expect(lista.data.map((t) => t.id)).toContain(transacao.id);

      const agora = new Date();
      await esperarStatus(
        await api.post(s, '/budgets/upsert', {
          categoryId: categoria.categoryId,
          monthlyLimit: 1000,
          month: agora.getMonth() + 1,
          year: agora.getFullYear(),
        }),
        200,
      );
      await esperarStatus(await api.post(s, '/goals', { name: 'Reserva E2E', targetAmount: 5000 }), 201);
    });

    await test.step('cancelar agenda o fim, aqui e no Stripe', async () => {
      const resposta = await lerJson<{ cancelAtPeriodEnd: boolean }>(await api.post(s, '/subscriptions/me/cancel'), 200);
      expect(resposta.cancelAtPeriodEnd).toBe(true);
      expect((await lerAssinatura(s)).effectivePlanType).toBe('PRO');
      expect((await assinaturaDoCliente(s.email)).cancel_at_period_end).toBe(true);
    });

    await test.step('fim do periodo: Stripe encerra e o plano volta a FREE', async () => {
      await cancelarAgora((await assinaturaDoCliente(s.email)).id);
      await esperarPlano(s, 'FREE');
      await expect.poll(statusDoOverview, { timeout: 30_000 }).toBe(402);
    });
  },
);
