import { criarCupom } from '../lib/admin';
import { lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { CARTOES, pagarCheckout, preencherCheckout } from '../lib/stripe-checkout';
import { assinaturaDoCliente, forcarCobrancaRecusada } from '../lib/stripe-api';
import { expect, test } from '../lib/test';
import type { Page } from '@playwright/test';

async function assinarPro(s: Sessao, page: Page, couponCode?: string): Promise<void> {
  const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
    await api.post(s, '/subscriptions/checkout', { planType: 'PRO', couponCode }),
    201,
  );
  expect(checkoutUrl).toContain('cs_test_');
  await pagarCheckout(page, checkoutUrl, s.email);
  await esperarPlano(s, 'PRO');
}

test(
  'trial de 7 dias direto para usuario novo (bug 2)',
  { tag: '@bug', annotation: { type: 'bug', description: '2: cadastro nao cria assinatura no billing' } },
  async ({ novaSessao }) => {
    const s = await novaSessao();

    const ativado = await lerJson<{ daysLeft: number }>(await api.post(s, '/subscriptions/trial'), 201);
    expect(ativado.daysLeft).toBe(7);
    expect(await lerAssinatura(s)).toMatchObject({
      effectivePlanType: 'PRO',
      status: 'TRIAL',
      hadTrial: true,
      daysLeftInTrial: 7,
    });
    await expect.poll(() => assuntosRecebidos(s.email), { timeout: 20_000 }).toContain('Seu trial Pro de 7 dias comecou');

    const segundo = await api.post(s, '/subscriptions/trial');
    expect(segundo.status()).toBe(409);
    expect(await segundo.json()).toEqual({ message: 'O período de trial já foi utilizado.' });
  },
);

test('cupom de 50% reduz o preco cobrado no Stripe', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  const planos = await lerJson<{ id: string; type: string; price: number }[]>(await s.request.get('/plans'), 200);
  const pro = planos.find((plano) => plano.type === 'PRO');
  if (!pro) throw new Error('plano PRO nao encontrado em GET /plans');

  await test.step('cupom inexistente e recusado', async () => {
    const resposta = await api.post(s, '/subscriptions/checkout', { planType: 'PRO', couponCode: 'NAOEXISTE' });
    expect(resposta.status()).toBe(404);
    expect(await resposta.json()).toEqual({ message: 'Cupom inválido ou revogado.' });
  });

  const codigo = `E2E${Date.now()}`;
  await test.step('admin cria o cupom e o usuario paga com ele', async () => {
    await criarCupom(codigo, 50, pro.id);
    await assinarPro(s, page, codigo);
  });

  await test.step('o Stripe cobra metade do preco', async () => {
    const assinatura = await assinaturaDoCliente(s.email);
    expect(assinatura.items.data[0].price.unit_amount).toBe(Math.round(pro.price * 0.5 * 100));
  });

  await test.step('o mesmo cupom nao vale de novo', async () => {
    const resposta = await api.post(s, '/subscriptions/coupon/apply', { couponCode: codigo });
    expect(resposta.status()).toBe(422);
    expect(await resposta.json()).toEqual({ message: 'Este cupom já foi utilizado por este usuário.' });
  });
});

test('cartao recusado no Checkout mantem o usuario no FREE', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
    await api.post(s, '/subscriptions/checkout', { planType: 'PRO' }),
    201,
  );

  await preencherCheckout(page, checkoutUrl, s.email, CARTOES.recusado);

  await expect(page.getByText(/declined|recusado/i).first()).toBeVisible({ timeout: 30_000 });
  expect((await lerAssinatura(s)).effectivePlanType).toBe('FREE');
});

test(
  'cobranca recorrente recusada: e-mail de falha e assinatura em atraso (bugs 1 e 3)',
  {
    tag: '@bug',
    annotation: {
      type: 'bug',
      description:
        '1 e 3: invoice.payment_failed ignorado (bug 1); GET /subscriptions/me quebra com PAST_DUE (bug 3) so aparece depois do bug 1 corrigido',
    },
  },
  async ({ novaSessao, page }) => {
    const s = await novaSessao();
    await assinarPro(s, page);

    await forcarCobrancaRecusada(await assinaturaDoCliente(s.email));

    await expect
      .poll(() => assuntosRecebidos(s.email), {
        timeout: 60_000,
        message: 'bug 1: invoice.payment_failed ignorado (o bug 3 so aparece depois que o bug 1 for corrigido)',
      })
      .toContain('Não conseguimos processar seu pagamento — FinWise');
    const resposta = await api.get(s, '/subscriptions/me');
    expect(resposta.status(), 'GET /subscriptions/me nao pode quebrar com assinatura em atraso').toBe(200);
    expect((await resposta.json()).status).toBe('PAST_DUE');
  },
);

test(
  'voltar para FREE encerra a cobranca no Stripe (bug 4)',
  { tag: '@bug', annotation: { type: 'bug', description: '4: downgrade nao cancela no Stripe' } },
  async ({ novaSessao, page }) => {
    const s = await novaSessao();
    await assinarPro(s, page);

    await lerJson(await api.put(s, '/subscriptions/me/plan', { planType: 'FREE' }), 200);

    await expect
      .poll(
        async () => {
          const assinatura = await assinaturaDoCliente(s.email);
          return assinatura.status === 'canceled' || assinatura.cancel_at_period_end;
        },
        { timeout: 15_000, message: 'assinatura no Stripe continua cobrando depois do downgrade' },
      )
      .toBe(true);
  },
);
