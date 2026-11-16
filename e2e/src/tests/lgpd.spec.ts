import { gunzipSync } from 'node:zlib';
import { criarInstituicao } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { api, Sessao } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface PedidoExportacao {
  id: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
}

async function exportarEBaixar(s: Sessao): Promise<Record<string, unknown>> {
  const pedido = await lerJson<PedidoExportacao>(await api.post(s, '/me/export'), 201);
  expect(pedido.status).toBe('pending');

  await expect
    .poll(
      async () => {
        const pedidos = await lerJson<PedidoExportacao[]>(await api.get(s, '/me/export/requests'), 200);
        return pedidos.find((p) => p.id === pedido.id)?.status;
      },
      { timeout: 30_000, message: 'exportacao nao ficou pronta' },
    )
    .toBe('ready');

  const arquivo = await api.get(s, `/me/export/download/${pedido.id}`);
  await esperarStatus(arquivo, 200);
  expect(arquivo.headers()['content-type']).toContain('application/gzip');
  return JSON.parse(gunzipSync(await arquivo.body()).toString('utf-8'));
}

test('exportacao de dados pessoais', async ({ novaSessao }) => {
  const s = await novaSessao();

  const dados = await test.step('pede, espera e baixa a exportacao', () => exportarEBaixar(s));

  await test.step('o arquivo traz perfil e plano', async () => {
    expect(dados).toHaveProperty('exportedAt');
    expect(dados).toHaveProperty('auth.profile');
    expect(dados).toHaveProperty('billingSnapshot.currentPlan.effectivePlanType', 'FREE');
  });

  await test.step('segundo pedido no mesmo dia e recusado', async () => {
    await esperarStatus(await api.post(s, '/me/export'), 429);
  });
});

test(
  'exportacao inclui dados financeiros (bug 8: lacuna LGPD)',
  { tag: '@bug', annotation: { type: 'bug', description: '8: exportacao so com dados do auth, nao inclui o core-finance' } },
  async ({ novaSessao }) => {
    const s = await novaSessao();
    await esperarStatus(await api.post(s, '/accounts', { name: 'Conta LGPD E2E', institutionId: await criarInstituicao(s) }), 201);

    const dados = await exportarEBaixar(s);

    expect(JSON.stringify(dados), 'exportacao LGPD precisa trazer os dados do core-finance').toContain('Conta LGPD E2E');
  },
);

test('exclusao de conta', async ({ novaSessao }) => {
  const s = await novaSessao();

  await esperarStatus(await api.delete(s, '/me'), 204);

  await test.step('token antigo deixa de valer', async () => {
    await esperarStatus(await api.get(s, '/auth/me'), 401);
  });
  await test.step('login e renovacao sao recusados', async () => {
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }), 400);
    await esperarStatus(await s.request.post('/auth/refresh'), 401);
  });
});
