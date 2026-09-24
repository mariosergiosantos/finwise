import { randomUUID } from 'node:crypto';
import { categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { pagarCheckout } from '../lib/stripe-checkout';
import { expect, test } from '../lib/test';

async function nomesDasContasDaFamilia(s: Sessao): Promise<string[]> {
  const contas = await lerJson<{ name: string }[]>(await api.get(s, '/accounts', { scope: 'family' }), 200);
  return contas.map((conta) => conta.name);
}

test('plano Familia: convite, dados compartilhados e remocao', async ({ novaSessao, page }) => {
  const dono = await novaSessao();
  const membro = await novaSessao();
  const recusante = await novaSessao();

  await test.step('sem o plano Familia o convite e recusado', async () => {
    const resposta = await api.post(dono, '/subscriptions/family/invite', { email: membro.email });
    expect(resposta.status()).toBe(409);
    expect(await resposta.json()).toEqual({ message: 'É necessário o plano Família para convidar membros.' });
  });

  await test.step('dono assina o plano Familia', async () => {
    if (process.env.E2E_SEM_PAGAMENTO === '1') {
      // Sem Stripe (PAYMENTS_ENABLED=false) o billing aceita a troca direta de plano.
      await esperarStatus(await api.put(dono, '/subscriptions/me/plan', { planType: 'FAMILY' }), 200);
    } else {
      const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
        await api.post(dono, '/subscriptions/checkout', { planType: 'FAMILY' }),
        201,
      );
      expect(checkoutUrl).toContain('cs_test_');
      await pagarCheckout(page, checkoutUrl, dono.email);
    }
    await esperarPlano(dono, 'FAMILY');
  });

  let memberId = '';
  await test.step('convite chega por e-mail e e aceito', async () => {
    memberId = (await lerJson<{ memberId: string }>(await api.post(dono, '/subscriptions/family/invite', { email: membro.email }), 201)).memberId;
    await expect
      .poll(() => assuntosRecebidos(membro.email), { timeout: 20_000 })
      .toContain('Voce foi convidado para um grupo familiar no FinWise');

    const { invites } = await lerJson<{ invites: { memberId: string; ownerEmail: string }[] }>(
      await api.get(membro, '/subscriptions/family/invites'),
      200,
    );
    expect(invites).toEqual([expect.objectContaining({ memberId, ownerEmail: dono.email })]);

    await esperarStatus(await api.post(membro, `/subscriptions/family/accept/${memberId}`), 200);
    await esperarPlano(membro, 'FAMILY');
    expect((await lerAssinatura(membro)).isFamilyMember).toBe(true);
  });

  await test.step('convite recusado nao pode ser recusado de novo', async () => {
    const convite = await lerJson<{ memberId: string }>(
      await api.post(dono, '/subscriptions/family/invite', { email: recusante.email }),
      201,
    );
    await esperarStatus(await api.post(recusante, `/subscriptions/family/invites/${convite.memberId}/decline`), 200);
    await esperarStatus(await api.post(recusante, `/subscriptions/family/invites/${convite.memberId}/decline`), 404);
  });

  await test.step('dono nao pode se convidar', async () => {
    const resposta = await api.post(dono, '/subscriptions/family/invite', { email: dono.email });
    expect(resposta.status()).toBe(409);
    expect(await resposta.json()).toEqual({ message: 'Você não pode se convidar.' });
  });

  await test.step('membro ve so o que o dono compartilhou', async () => {
    const categoria = await categoriaComSubcategoria(dono);
    const casa = await lerJson<{ id: string }>(await api.post(dono, '/accounts', { name: 'Conta Casa E2E', sharedWithFamily: true }), 201);
    const pessoal = await lerJson<{ id: string }>(await api.post(dono, '/accounts', { name: 'Conta Pessoal E2E' }), 201);
    for (const [descricao, accountId] of [['Aluguel E2E', casa.id], ['Presente E2E', pessoal.id]]) {
      await esperarStatus(
        await api.post(dono, '/transactions', { description: descricao, amount: 100, type: 'expense', ...categoria, accountId, transactionDate: hoje() }),
        201,
      );
    }

    await expect.poll(() => nomesDasContasDaFamilia(membro), { timeout: 30_000 }).toContain('Conta Casa E2E');
    expect(await nomesDasContasDaFamilia(membro)).not.toContain('Conta Pessoal E2E');

    const transacoes = await lerJson<{ data: { description: string }[] }>(
      await api.get(membro, '/transactions', { scope: 'family', search: 'E2E' }),
      200,
    );
    const descricoes = transacoes.data.map((t) => t.description);
    expect(descricoes).toContain('Aluguel E2E');
    expect(descricoes).not.toContain('Presente E2E');

    await esperarStatus(await api.get(membro, '/accounts', { scope: dono.userId }), 200);
    await esperarStatus(await api.get(membro, '/accounts', { scope: randomUUID() }), 403);
  });

  await test.step('removido do grupo, membro volta ao FREE e perde a visao', async () => {
    await esperarStatus(await api.delete(dono, `/subscriptions/family/members/${memberId}`), 204);
    await esperarPlano(membro, 'FREE');
    await expect
      .poll(async () => (await api.get(membro, '/accounts', { scope: dono.userId })).status(), { timeout: 30_000 })
      .toBe(403);
    await expect.poll(() => nomesDasContasDaFamilia(membro), { timeout: 30_000 }).not.toContain('Conta Casa E2E');
  });
});

test(
  'trial de 7 dias do plano Familia (bug 10)',
  { tag: '@bug', annotation: { type: 'bug', description: '10: trial so existe para o PRO' } },
  async ({ novaSessao }) => {
    const s = await novaSessao();
    // CONTORNO DO BUG 2: o cadastro nao cria a assinatura no billing.
    await esperarStatus(await api.put(s, '/subscriptions/me/plan', { planType: 'FREE' }), 200);

    await esperarStatus(await api.post(s, '/subscriptions/trial', { planType: 'FAMILY' }), 201);

    const assinatura = await lerAssinatura(s);
    expect(assinatura.status).toBe('TRIAL');
    expect(assinatura.effectivePlanType, 'bug 10: o trial ignorou o plano pedido e ativou outro').toBe('FAMILY');
  },
);
