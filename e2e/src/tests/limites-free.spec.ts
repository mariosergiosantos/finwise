import { CSV_EXTRATO } from '../fixtures/arquivos';
import { arvoreCategorias, categoriaComSubcategoria, criarInstituicao, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { api } from '../lib/sessao';
import { expect, test } from '../lib/test';

test('contas: 2 no FREE, a terceira pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  const institutionId = await criarInstituicao(s);
  await esperarStatus(await api.post(s, '/accounts', { name: 'Conta 1', institutionId }), 201);
  await esperarStatus(await api.post(s, '/accounts', { name: 'Conta 2', institutionId }), 201);

  const bloqueio = await lerJson(await api.post(s, '/accounts', { name: 'Conta 3', institutionId }), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'accounts_active', limit: 2 });
});

test('metas: 2 no FREE, a terceira pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  await esperarStatus(await api.post(s, '/goals', { name: 'Meta 1', targetAmount: 100 }), 201);
  await esperarStatus(await api.post(s, '/goals', { name: 'Meta 2', targetAmount: 100 }), 201);

  const bloqueio = await lerJson(await api.post(s, '/goals', { name: 'Meta 3', targetAmount: 100 }), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'goals_active', limit: 2 });
});

test('orcamentos: 3 no FREE, o quarto pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  const categorias = (await arvoreCategorias(s)).slice(0, 4).map((c) => c.id);
  expect(categorias, 'precisa de 4 categorias raiz do sistema').toHaveLength(4);
  const agora = new Date();
  const orcamento = (categoryId: string) => ({
    categoryId,
    monthlyLimit: 500,
    month: agora.getMonth() + 1,
    year: agora.getFullYear(),
  });

  for (const categoryId of categorias.slice(0, 3)) {
    await esperarStatus(await api.post(s, '/budgets/upsert', orcamento(categoryId)), 200);
  }
  const bloqueio = await lerJson(await api.post(s, '/budgets/upsert', orcamento(categorias[3])), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'budgets_active', limit: 3 });
});

test('transacoes: 50 por mes no FREE', async ({ novaSessao }) => {
  const s = await novaSessao();
  const categoria = await categoriaComSubcategoria(s);
  const lote = (quantidade: number) =>
    Array.from({ length: quantidade }, (_, i) => ({
      description: `Lote E2E ${i + 1}`,
      amount: 10,
      type: 'expense',
      ...categoria,
      transactionDate: hoje(),
    }));

  await test.step('lote de 51 e recusado inteiro', async () => {
    const bloqueio = await lerJson(await api.post(s, '/transactions/bulk', { transactions: lote(51) }), 402);
    expect(bloqueio).toMatchObject({ featureKey: 'transactions_per_month', limit: 50 });
  });

  await test.step('lote de 50 passa e a proxima transacao e recusada', async () => {
    const criado = await lerJson<{ count: number }>(await api.post(s, '/transactions/bulk', { transactions: lote(50) }), 201);
    expect(criado.count).toBe(50);
    await esperarStatus(await api.post(s, '/transactions', lote(1)[0]), 402);
  });
});

test('recursos pagos respondem 402 no FREE', async ({ novaSessao }) => {
  const s = await novaSessao();

  for (const rota of ['/analytics/overview', '/analytics/financial-rule', '/analytics/subscriptions', '/analytics/budget-variance']) {
    await test.step(`GET ${rota}`, async () => esperarStatus(await api.get(s, rota), 402));
  }
  for (const rota of ['/analytics/budget-spending', '/analytics/summary']) {
    await test.step(`GET ${rota} continua liberado`, async () => esperarStatus(await api.get(s, rota), 200));
  }
  await test.step('leitura de extrato', async () => esperarStatus(await api.upload(s, '/invoices/parse', CSV_EXTRATO), 402));
  await test.step('upload com categorizacao por IA', async () =>
    esperarStatus(await api.upload(s, '/transactions/upload', CSV_EXTRATO), 402));
  await test.step('insights de IA', async () => esperarStatus(await api.post(s, '/ai-insights/generate'), 402));
});
