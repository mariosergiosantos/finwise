import { esperarStatus, lerJson } from '../lib/http';
import { ativarTrialPro } from '../lib/planos';
import { api } from '../lib/sessao';
import { expect, test } from '../lib/test';

test('FREE nao acessa investimentos e financiamentos', async ({ novaSessao }) => {
  const s = await novaSessao();

  expect((await api.post(s, '/investments', { name: 'CDB FREE', amount: 100 })).status()).toBe(402);
  expect((await api.get(s, '/financings')).status()).toBe(402);
});

// Instituicao agora mora no core-finance-service e vale para o plano FREE: ela agrupa as
// contas e cartoes ("Banco E2E" -> conta corrente + cartao), sem a entidade "produto".
test('instituicao agrupa contas e cartoes no plano FREE', async ({ novaSessao }) => {
  const s = await novaSessao();
  const banco = { name: 'Banco E2E', sigla: 'BE', color: '#0055AA' };

  const criada = await lerJson<{ id: string }>(await api.post(s, '/institutions', banco), 201);
  const duplicada = await api.post(s, '/institutions', banco);
  expect(duplicada.status()).toBe(409);
  expect(await duplicada.json()).toEqual({ message: 'Ja existe uma instituicao com este nome.' });

  await esperarStatus(await api.post(s, '/accounts', { name: 'Cartao E2E', type: 'credit_card', institutionId: criada.id }), 201);

  const contas = await lerJson<{ name: string; institution: { id: string; name: string } | null }[]>(await api.get(s, '/accounts'), 200);
  expect(contas.find((c) => c.name === 'Cartao E2E')?.institution).toMatchObject({ id: criada.id, name: 'Banco E2E' });

  expect((await api.delete(s, `/institutions/${criada.id}`)).status()).toBe(409);
});

test('investimentos e resumo', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  await esperarStatus(await api.post(s, '/investments', { name: 'CDB E2E', amount: 1000 }), 201);
  await esperarStatus(await api.post(s, '/investments', { name: 'Tesouro E2E', amount: 500 }), 201);

  const lista = await lerJson<{ meta: { total: number } }>(await api.get(s, '/investments'), 200);
  expect(lista.meta.total).toBe(2);
  const resumo = await lerJson<{ totalInvested: number; count: number }>(await api.get(s, '/investments/summary'), 200);
  expect(resumo).toMatchObject({ totalInvested: 1500, count: 2 });
});

test('financiamento com saldo devedor atualizado', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  const financiamento = await lerJson<{ id: string }>(
    await api.post(s, '/financings', {
      name: 'Carro E2E',
      type: 'vehicle',
      total_amount: 30000,
      monthly_payment: 1000,
      installments_total: 30,
      start_date: '2026-01-10',
    }),
    201,
  );
  await esperarStatus(await api.post(s, `/financings/${financiamento.id}/balance`, { outstanding_amount: 29000, installments_paid: 1 }), 200);

  const resumo = await lerJson<Record<string, number>>(await api.get(s, '/financings/summary'), 200);
  expect(resumo).toMatchObject({ totalDebt: 29000, totalInstallmentsRemaining: 29, count: 1 });
});
