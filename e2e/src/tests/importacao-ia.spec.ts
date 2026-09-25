import { CSV_EXTRATO } from '../fixtures/arquivos';
import { categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { ativarTrialPro } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface ItemPrevia {
  description: string;
  amount: number;
  date: string;
  type: 'income' | 'expense';
  categoryId: string | null;
  subCategoryId: string | null;
}

async function consentirIa(s: Sessao): Promise<void> {
  await esperarStatus(await api.post(s, '/me/consents', { aiProcessing: true }), 200);
}

async function criarTransacao(s: Sessao): Promise<void> {
  await esperarStatus(
    await api.post(s, '/transactions', {
      description: 'Supermercado E2E',
      amount: 320,
      type: 'expense',
      ...(await categoriaComSubcategoria(s)),
      transactionDate: hoje(),
    }),
    201,
  );
}

test('importacao de extrato pelo fluxo do app', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  await test.step('sem consentimento de IA a leitura e recusada', async () => {
    const resposta = await api.upload(s, '/invoices/parse', CSV_EXTRATO);
    expect(resposta.status()).toBe(403);
    expect(await resposta.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
  });

  await consentirIa(s);

  const previa = await test.step('le o extrato e a IA sugere categorias', async () => {
    const corpo = await lerJson<{ totalFound: number; transactions: ItemPrevia[] }>(
      await api.upload(s, '/invoices/parse', CSV_EXTRATO),
      200,
    );
    expect(corpo.totalFound).toBe(2);
    expect(corpo.transactions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ description: 'Padaria Pao Quente', amount: 12.5, type: 'expense' }),
        expect.objectContaining({ description: 'Posto Shell', amount: 150, type: 'expense' }),
      ]),
    );
    for (const item of corpo.transactions) {
      expect(item.categoryId, `IA nao categorizou "${item.description}". ai-service e GEMINI_API_KEY ok?`).toBeTruthy();
      expect(item.subCategoryId).toBeTruthy();
    }
    return corpo.transactions;
  });

  await test.step('confirma a importacao', async () => {
    const arquivo = await lerJson<{ id: string }>(
      await api.post(s, '/imported-files', { fileName: CSV_EXTRATO.name, fileType: 'csv', transactionsCount: 2 }),
      201,
    );
    const criado = await lerJson<{ count: number }>(
      await api.post(s, '/transactions/bulk', {
        importedFileId: arquivo.id,
        transactions: previa.map((item) => ({
          description: item.description,
          amount: item.amount,
          type: item.type,
          categoryId: item.categoryId,
          subCategoryId: item.subCategoryId,
          transactionDate: item.date.slice(0, 10),
        })),
      }),
      201,
    );
    expect(criado.count).toBe(2);

    const arquivos = await lerJson<{ fileName: string }[]>(await api.get(s, '/imported-files'), 200);
    expect(arquivos.map((a) => a.fileName)).toContain(CSV_EXTRATO.name);
    const lista = await lerJson<{ data: { type: string }[] }>(await api.get(s, '/transactions', { search: 'Posto Shell' }), 200);
    expect(lista.data.map((t) => t.type)).toEqual(['expense']);
  });
});

test(
  'upload direto grava despesas como despesa (bug 5)',
  { tag: '@bug', annotation: { type: 'bug', description: '5: upload grava tudo como receita (income) em vez de despesa' } },
  async ({ novaSessao }) => {
    const s = await novaSessao();
    await ativarTrialPro(s);
    await consentirIa(s);

    const corpo = await lerJson<{ uploaded: unknown[] }>(await api.upload(s, '/transactions/upload', CSV_EXTRATO), 200);
    expect(corpo.uploaded).toHaveLength(2);

    const lista = await lerJson<{ data: { type: string }[] }>(await api.get(s, '/transactions'), 200);
    expect(lista.data.map((t) => t.type)).toEqual(['expense', 'expense']);
  },
);

test('insights de IA', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  await consentirIa(s);
  await criarTransacao(s);

  const gerados = await lerJson<{ title: string; description: string; type: string }[]>(
    await api.post(s, '/ai-insights/generate'),
    200,
  );
  expect(gerados.length).toBeGreaterThanOrEqual(1);
  expect(gerados.length).toBeLessThanOrEqual(4);
  for (const insight of gerados) {
    expect(['saving', 'alert', 'tip']).toContain(insight.type);
    expect(insight.title.length).toBeGreaterThan(0);
  }

  const lidos = await lerJson<unknown[]>(await api.get(s, '/ai-insights'), 200);
  expect(lidos).toHaveLength(gerados.length);
});

test(
  'insights logo apos o upgrade, sem renovar o token (bug 7)',
  { tag: '@bug', annotation: { type: 'bug', description: '7: plano lido do JWT, POST /ai-insights/generate responde 402 sem renovar o token' } },
  async ({ novaSessao }) => {
    const s = await novaSessao();
    await ativarTrialPro(s, { renovarToken: false });
    await consentirIa(s);
    await criarTransacao(s);

    await esperarStatus(await api.post(s, '/ai-insights/generate'), 200);
  },
);

test('analytics avancado com PRO', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  await criarTransacao(s);

  const overview = await lerJson<Record<string, unknown>>(await api.get(s, '/analytics/overview'), 200);
  for (const campo of ['period', 'totalSpent', 'totalIncome', 'financialRule', 'healthGoal', 'spendingByCategory']) {
    expect(overview).toHaveProperty(campo);
  }
  const regra = await lerJson<Record<string, unknown>>(await api.get(s, '/analytics/financial-rule'), 200);
  for (const campo of ['totalIncome', 'essentialPercent', 'lifestylePercent', 'savingsPercent']) {
    expect(regra).toHaveProperty(campo);
  }
  expect(Array.isArray(await lerJson(await api.get(s, '/analytics/budget-variance'), 200))).toBe(true);
  expect(Array.isArray(await lerJson(await api.get(s, '/analytics/subscriptions'), 200))).toBe(true);
});
