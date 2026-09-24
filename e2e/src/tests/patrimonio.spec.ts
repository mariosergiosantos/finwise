import { esperarStatus, lerJson } from '../lib/http';
import { ativarTrialPro } from '../lib/planos';
import { api } from '../lib/sessao';
import { expect, test } from '../lib/test';

test(
  'FREE nao acessa investimentos e financiamentos (bug 6)',
  { tag: '@bug', annotation: { type: 'bug', description: '6: wealth-service sem gate de plano' } },
  async ({ novaSessao }) => {
    const suave = expect.configure({ soft: true });
    const s = await novaSessao();

    suave((await api.post(s, '/investments', { name: 'CDB FREE', amount: 100 })).status()).toBe(402);
    suave((await api.get(s, '/financings')).status()).toBe(402);
  },
);

test('instituicoes e produtos', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  const banco = { name: 'Banco E2E', sigla: 'BE', color: '#0055AA' };

  const criada = await lerJson<{ id: string }>(await api.post(s, '/institutions', banco), 201);
  const duplicada = await api.post(s, '/institutions', banco);
  expect(duplicada.status()).toBe(409);
  expect(await duplicada.json()).toEqual({ message: 'Institution already exists for this user' });

  await esperarStatus(await api.post(s, `/institutions/${criada.id}/products`, { type: 'broker', nickname: 'Corretora E2E' }), 201);
  const lista = await lerJson<{ id: string; products: unknown[] }[]>(await api.get(s, '/institutions'), 200);
  expect(lista.find((i) => i.id === criada.id)?.products).toHaveLength(1);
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

test('financiamento com parcela paga', async ({ novaSessao }) => {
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
  await esperarStatus(await api.post(s, `/financings/${financiamento.id}/pay`), 200);

  const resumo = await lerJson<Record<string, number>>(await api.get(s, '/financings/summary'), 200);
  expect(resumo).toMatchObject({ totalDebt: 29000, totalInstallmentsRemaining: 29, count: 1 });
});
