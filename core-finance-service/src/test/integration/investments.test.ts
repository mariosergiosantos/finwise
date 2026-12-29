import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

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

async function makeProUser() {
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  return user;
}

async function createInvestmentAccount(token: string, institutionId: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/accounts',
    headers: authHeader(token),
    payload: { name: 'Corretora', type: 'investment', institutionId },
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}

describe('Jornada: autenticacao de investimentos', () => {
  it('rejeita acesso sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/investments' });
    expect(res.statusCode).toBe(401);
  });

  it('rejeita token invalido (401)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/investments',
      headers: { authorization: 'Bearer not-a-real-token' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: CRUD de investimento', () => {
  it('cria, busca, lista, atualiza e exclui um investimento', async () => {
    const user = await makeProUser();

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: {
        name: 'Tesouro Selic 2029',
        type: 'fixed_income',
        institution: 'Banco do Brasil',
        amount: 1000,
        current_value: 1050,
        start_date: '2026-01-10',
        rate: 11.5,
        rate_type: 'posfixado',
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body).toMatchObject({
      name: 'Tesouro Selic 2029',
      type: 'fixed_income',
      amount: 1000,
      currentValue: 1050,
      status: 'active',
    });
    const id = body.id;

    // Persistido no banco e escopado ao usuario.
    const row = await prisma.investment.findUnique({ where: { id } });
    expect(row?.userId).toBe(user.userId);

    const fetched = await app.inject({
      method: 'GET',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().id).toBe(id);

    const listed = await app.inject({
      method: 'GET',
      url: '/investments',
      headers: authHeader(user.token),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().meta.total).toBe(1);
    expect(listed.json().data).toHaveLength(1);

    const updated = await app.inject({
      method: 'PUT',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
      payload: { current_value: 1100, status: 'redeemed' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ currentValue: 1100, status: 'redeemed' });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.investment.count({ where: { id } })).toBe(0);
  });

  it('aplica default type fixed_income e current_value = amount quando omitidos', async () => {
    const user = await makeProUser();
    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'Poupanca', amount: 500 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      type: 'fixed_income',
      amount: 500,
      currentValue: 500,
    });
  });

  it('rejeita corpo invalido (amount negativo) com 400', async () => {
    const user = await makeProUser();
    const res = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'X', amount: -10 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('Jornada: isolamento por usuario e 404', () => {
  it('nao expoe investimento de outro usuario (404)', async () => {
    const owner = await makeProUser();
    const other = await makeProUser();

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(owner.token),
      payload: { name: 'Cripto', type: 'crypto', amount: 200 },
    });
    const id = created.json().id;

    const res = await app.inject({
      method: 'GET',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
    });
    expect(res.statusCode).toBe(404);

    const upd = await app.inject({
      method: 'PUT',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
      payload: { amount: 999 },
    });
    expect(upd.statusCode).toBe(404);

    const del = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
    });
    expect(del.statusCode).toBe(404);
  });

  it('retorna 404 para id inexistente', async () => {
    const user = await makeProUser();
    const res = await app.inject({
      method: 'GET',
      url: '/investments/00000000-0000-0000-0000-000000000000',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: filtros de listagem e resumo', () => {
  it('filtra por type e status', async () => {
    const user = await makeProUser();
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'RF', type: 'fixed_income', amount: 100, status: 'active' },
    });
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'Acoes', type: 'variable_income', amount: 300, status: 'redeemed' },
    });

    const byType = await app.inject({
      method: 'GET',
      url: '/investments?type=variable_income&includeRedeemed=true',
      headers: authHeader(user.token),
    });
    expect(byType.json().meta.total).toBe(1);
    expect(byType.json().data[0].name).toBe('Acoes');

    const byStatus = await app.inject({
      method: 'GET',
      url: '/investments?status=active',
      headers: authHeader(user.token),
    });
    expect(byStatus.json().meta.total).toBe(1);
    expect(byStatus.json().data[0].name).toBe('RF');
  });

  it('agrega resumo apenas de investimentos ativos', async () => {
    const user = await makeProUser();
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: {
        name: 'A',
        type: 'fixed_income',
        institution: 'XP',
        amount: 1000,
        current_value: 1200,
        status: 'active',
      },
    });
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'B', amount: 5000, status: 'redeemed' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/investments/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    const summary = res.json();
    expect(summary.count).toBe(1);
    expect(summary.totalInvested).toBe(1000);
    expect(summary.totalCurrentValue).toBe(1200);
    expect(summary.totalReturns).toBe(200);
    expect(summary.returnPercentage).toBe(20);
    expect(summary.byInstitution.XP).toEqual({ invested: 1000, current: 1200 });
    expect(summary.byType.fixed_income).toEqual({ invested: 1000, current: 1200 });
  });
});

describe('Jornada: gate de patrimônio', () => {
  it('responde 402 para quem não tem a feature wealth_management (plano Free)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const res = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'wealth_management' });
  });
});

describe('Jornada: vínculo com conta e instituição (FKs reais)', () => {
  it('grava o vínculo e solta (SET NULL) quando a conta é excluída', async () => {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token);
    const accountId = await createInvestmentAccount(user.token, institutionId);

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'CDB', amount: 1000, institution: 'Banco Teste', institution_id: institutionId, account_id: accountId },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ account_id: accountId, institution_id: institutionId });

    await prisma.account.delete({ where: { id: accountId } });

    const row = await prisma.investment.findUnique({ where: { id: created.json().id } });
    expect(row?.accountId).toBeNull();
    expect(row?.institutionId).toBe(institutionId);
  });

  it('conta de investimento com posição não troca de tipo (409) nem escapa da trava de exclusão (WEA-02)', async () => {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token);
    const accountId = await createInvestmentAccount(user.token, institutionId);
    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'CDB', amount: 1000, institution: 'Banco Teste', institution_id: institutionId, account_id: accountId },
    });
    expect(created.statusCode).toBe(201);

    const troca = await app.inject({
      method: 'PUT',
      url: `/accounts/${accountId}`,
      headers: authHeader(user.token),
      payload: { type: 'checking' },
    });
    expect(troca.statusCode).toBe(409);
    expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).type).toBe('investment');

    const exclusao = await app.inject({ method: 'DELETE', url: `/accounts/${accountId}`, headers: authHeader(user.token) });
    expect(exclusao.statusCode).toBe(409);

    // Renomear continua valendo.
    const renomear = await app.inject({
      method: 'PUT',
      url: `/accounts/${accountId}`,
      headers: authHeader(user.token),
      payload: { name: 'Corretora nova' },
    });
    expect(renomear.statusCode).toBe(200);
  });

  it('recusa conta de outro usuário (400) e não grava', async () => {
    const owner = await makeProUser();
    const intruder = await makeProUser();
    const accountId = await createInvestmentAccount(owner.token, await createInstitution(app, owner.token));

    const res = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'CDB', amount: 1000, account_id: accountId },
    });

    expect(res.statusCode).toBe(400);
    expect(await prisma.investment.count()).toBe(0);
  });

  it('recusa instituição de outro usuário (400), no create e no update', async () => {
    const owner = await makeProUser();
    const intruder = await makeProUser();
    const institutionId = await createInstitution(app, owner.token);

    const create = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'CDB', amount: 1000, institution_id: institutionId },
    });
    expect(create.statusCode).toBe(400);

    const mine = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'Meu CDB', amount: 1000 },
    });
    const update = await app.inject({
      method: 'PUT',
      url: `/investments/${mine.json().id}`,
      headers: authHeader(intruder.token),
      payload: { institution_id: institutionId },
    });
    expect(update.statusCode).toBe(400);
  });
});

describe('Jornada: aporte, resgate e rendimento de investimento', () => {
  async function criarPosicao(user: { token: string }, overrides: Record<string, unknown> = {}) {
    const res = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'CDB Banco X', type: 'fixed_income', amount: 1000, current_value: 1500, ...overrides },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  async function criarConta(user: { token: string }, name = 'Conta corrente') {
    const institutionId = await createInstitution(app, user.token, `Banco ${name}`);
    const res = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name, type: 'checking', institutionId },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  const movimentar = (user: { token: string }, id: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: `/investments/${id}/movements`, headers: authHeader(user.token), payload });

  it('aportes simultaneos nao perdem atualizacao: a posicao fecha com a soma dos movimentos (WEA-01)', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user);

    const respostas = await Promise.all(
      Array.from({ length: 5 }, () => movimentar(user, id, { kind: 'contribution', amount: 100 })),
    );
    expect(respostas.map((res) => res.statusCode)).toEqual([201, 201, 201, 201, 201]);

    const posicao = (await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json();
    expect(posicao).toMatchObject({ amount: 1500, currentValue: 2000 });
    expect(await prisma.investmentMovement.count({ where: { investmentId: id } })).toBe(5);
  });

  it('aporte com conta: sobe a posicao e cria a saida, que conta nos totais; excluir a ponta desfaz tudo', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user);
    const accountId = await criarConta(user);

    const aporte = await movimentar(user, id, { kind: 'contribution', amount: 200, account_id: accountId, occurred_at: '2026-11-05' });
    expect(aporte.statusCode).toBe(201);
    expect(aporte.json().movement).toMatchObject({ kind: 'contribution', amount: 200 });

    const posicao = (await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json();
    expect(posicao).toMatchObject({ amount: 1200, currentValue: 1700 });

    const ponta = await prisma.transaction.findFirstOrThrow({ where: { userId: user.userId, accountId } });
    expect(ponta).toMatchObject({ type: 'expense', excludedFromTotals: false, exclusionReason: 'investment', description: 'Aporte em CDB Banco X' });
    expect(Number(ponta.amount)).toBe(200);
    expect(ponta.investmentMovementId).toBe(aporte.json().movement.id);

    const lista = (await app.inject({ method: 'GET', url: `/investments/${id}/movements`, headers: authHeader(user.token) })).json();
    expect(lista.data).toHaveLength(1);

    const exclusao = await app.inject({ method: 'DELETE', url: `/transactions/${ponta.id}`, headers: authHeader(user.token) });
    expect(exclusao.statusCode).toBe(204);

    expect(await prisma.investmentMovement.count({ where: { investmentId: id } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId, accountId } })).toBe(0);
    const depois = (await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json();
    expect(depois).toMatchObject({ amount: 1000, currentValue: 1500 });
  });

  it('resgate total com conta: zera a posicao, marca resgatada e creditou a conta; desfazer reabre', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user);
    const accountId = await criarConta(user);

    const resgate = await movimentar(user, id, { kind: 'withdrawal', amount: 1500, account_id: accountId });
    expect(resgate.statusCode).toBe(201);

    expect((await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json()).toMatchObject({
      amount: 0,
      currentValue: 0,
      status: 'redeemed',
    });
    expect(await prisma.transaction.findFirstOrThrow({ where: { accountId } })).toMatchObject({ type: 'income', excludedFromTotals: false });

    const desfazer = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}/movements/${resgate.json().movement.id}`,
      headers: authHeader(user.token),
    });
    expect(desfazer.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json()).toMatchObject({
      amount: 1000,
      currentValue: 1500,
      status: 'active',
    });
    expect(await prisma.transaction.count({ where: { accountId } })).toBe(0);
  });

  it('rendimento e perda ajustam so o valor atual, sem criar transacao', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user);

    expect((await movimentar(user, id, { kind: 'yield', amount: 50.25 })).statusCode).toBe(201);
    expect((await movimentar(user, id, { kind: 'loss', amount: 10 })).statusCode).toBe(201);

    expect((await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json()).toMatchObject({
      amount: 1000,
      currentValue: 1540.25,
    });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('recusa resgate acima do valor atual e conta de cartao ou de outro usuario (400)', async () => {
    const user = await makeProUser();
    const outro = await makeProUser();
    const id = await criarPosicao(user);
    const institutionId = await createInstitution(app, user.token, 'Corretora Y');
    const contaInvest = await createInvestmentAccount(user.token, institutionId);
    const contaDeOutro = await criarConta(outro, 'Conta alheia');
    const cartao = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Cartao', type: 'credit_card', institutionId },
    });
    expect(cartao.statusCode).toBe(201);

    expect((await movimentar(user, id, { kind: 'withdrawal', amount: 1500.01 })).statusCode).toBe(400);
    expect((await movimentar(user, id, { kind: 'contribution', amount: 10, account_id: cartao.json().id })).statusCode).toBe(400);
    expect((await movimentar(user, id, { kind: 'contribution', amount: 10, account_id: contaDeOutro })).statusCode).toBe(400);
    // Rendimento nao move dinheiro: informar conta e erro de validacao.
    expect((await movimentar(user, id, { kind: 'yield', amount: 10, account_id: contaInvest })).statusCode).toBe(400);
    expect(await prisma.investmentMovement.count()).toBe(0);
  });

  it('desfazer um aporte que ja foi resgatado e recusado (409) e nada muda', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user, { amount: 500, current_value: 500 });

    const aporte = await movimentar(user, id, { kind: 'contribution', amount: 500 });
    await movimentar(user, id, { kind: 'withdrawal', amount: 900 });

    const desfazer = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}/movements/${aporte.json().movement.id}`,
      headers: authHeader(user.token),
    });
    expect(desfazer.statusCode).toBe(409);
    expect(await prisma.investmentMovement.count({ where: { investmentId: id } })).toBe(2);
  });

  it('posicao conectada ao banco recusa movimento (409) e posicao de outro usuario e 404', async () => {
    const user = await makeProUser();
    const outro = await makeProUser();
    const id = await criarPosicao(user);
    await prisma.investment.update({ where: { id }, data: { source: 'open_finance' } });

    expect((await movimentar(user, id, { kind: 'yield', amount: 1 })).statusCode).toBe(409);

    await prisma.investment.update({ where: { id }, data: { source: 'manual' } });
    expect((await movimentar(outro, id, { kind: 'yield', amount: 1 })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: `/investments/${id}/movements`, headers: authHeader(outro.token) })).statusCode,
    ).toBe(404);
  });

  it('o aporte com conta ja conta como despesa: nao entra de novo no Futuro como transferencia', async () => {
    const user = await makeProUser();
    const id = await criarPosicao(user);
    const accountId = await criarConta(user);
    const hoje = new Date().toISOString().slice(0, 10);

    await movimentar(user, id, { kind: 'contribution', amount: 300, account_id: accountId, occurred_at: hoje });

    const { findFutureContributions } = await import('../../modules/analytics/future-contributions');
    const { selfScope } = await import('../../lib/data-scope');
    const inicio = new Date(`${hoje.slice(0, 7)}-01T00:00:00.000Z`);
    const fim = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0, 23, 59, 59, 999));

    await expect(findFutureContributions(selfScope(user.userId), inicio, fim)).resolves.toMatchObject({ investmentTransfers: 0 });
  });

  it('WEA-03: transferir para a corretora e aportar do caixa dela nao conta o dinheiro duas vezes no patrimonio nem no Futuro', async () => {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token, 'Corretora XP');
    const corrente = await criarConta(user, 'Corrente');
    const corretora = await createInvestmentAccount(user.token, institutionId);
    await prisma.account.update({ where: { id: corrente }, data: { initialBalance: 1000 } });
    const hoje = new Date().toISOString().slice(0, 10);

    // Patrimonio como o hub calcula: saldo das contas (caixa) + valor atual das posicoes.
    const patrimonio = async () => {
      const contas = (await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(user.token) })).json();
      const resumo = (await app.inject({ method: 'GET', url: '/investments/summary', headers: authHeader(user.token) })).json();
      const saldos = Object.fromEntries(contas.accounts.map((a: { id: string; balance: number }) => [a.id, a.balance]));
      return { saldos, total: (contas.totalBalance as number) + (resumo.totalCurrentValue as number) };
    };
    const futuro = async () => {
      const { findFutureContributions } = await import('../../modules/analytics/future-contributions');
      const { selfScope } = await import('../../lib/data-scope');
      const inicio = new Date(`${hoje.slice(0, 7)}-01T00:00:00.000Z`);
      const fim = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0, 23, 59, 59, 999));
      return (await findFutureContributions(selfScope(user.userId), inicio, fim)).investmentTransfers;
    };

    // Ponto de partida: R$ 1.000 na corrente e uma posicao de R$ 1.000 = R$ 2.000.
    const id = await criarPosicao(user, { amount: 1000, current_value: 1000, account_id: corretora });
    expect((await patrimonio()).total).toBe(2000);

    const transferencia = await app.inject({
      method: 'POST',
      url: '/transactions/transfers',
      headers: authHeader(user.token),
      payload: { fromAccountId: corrente, toAccountId: corretora, amount: 1000, date: hoje },
    });
    expect(transferencia.statusCode).toBe(201);
    expect((await patrimonio()).total).toBe(2000);
    expect(await futuro()).toBe(1000);

    // O caixa da corretora vira posicao: o dinheiro muda de lugar, nao aparece de novo.
    const aporte = await movimentar(user, id, { kind: 'contribution', amount: 1000, account_id: corretora, occurred_at: hoje });
    expect(aporte.statusCode).toBe(201);
    const depois = await patrimonio();
    expect(depois.saldos[corrente]).toBe(0);
    expect(depois.saldos[corretora]).toBe(0);
    expect(depois.total).toBe(2000);
    expect(await futuro()).toBe(1000);

    const ponta = await prisma.transaction.findFirstOrThrow({ where: { userId: user.userId, investmentMovementId: aporte.json().movement.id } });
    expect(ponta).toMatchObject({ accountId: corretora, type: 'expense', excludedFromTotals: true, exclusionReason: 'investment' });

    // Desfazer pela ponta devolve o caixa e tira o aporte da posicao: o patrimonio continua o mesmo.
    const exclusao = await app.inject({ method: 'DELETE', url: `/transactions/${ponta.id}`, headers: authHeader(user.token) });
    expect(exclusao.statusCode).toBe(204);
    const desfeito = await patrimonio();
    expect(desfeito.saldos[corretora]).toBe(1000);
    expect(desfeito.total).toBe(2000);
    expect(await futuro()).toBe(1000);
  });

  /** Corrente R$ 1.000 -> transferida para a corretora; posicao de R$ 1.000. Patrimonio e Futuro como o hub calcula. */
  async function cenarioCorretora() {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token, 'Corretora XP');
    const corrente = await criarConta(user, 'Corrente');
    const corretora = await createInvestmentAccount(user.token, institutionId);
    await prisma.account.update({ where: { id: corrente }, data: { initialBalance: 1000 } });
    const hoje = new Date().toISOString().slice(0, 10);
    const id = await criarPosicao(user, { amount: 1000, current_value: 1000, account_id: corretora });

    const patrimonio = async () => {
      const contas = (await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(user.token) })).json();
      const resumo = (await app.inject({ method: 'GET', url: '/investments/summary', headers: authHeader(user.token) })).json();
      const saldos = Object.fromEntries(contas.accounts.map((a: { id: string; balance: number }) => [a.id, a.balance]));
      return { saldos, total: (contas.totalBalance as number) + (resumo.totalCurrentValue as number) };
    };
    const futuro = async () => {
      const { findFutureContributions } = await import('../../modules/analytics/future-contributions');
      const { selfScope } = await import('../../lib/data-scope');
      const inicio = new Date(`${hoje.slice(0, 7)}-01T00:00:00.000Z`);
      const fim = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0, 23, 59, 59, 999));
      return (await findFutureContributions(selfScope(user.userId), inicio, fim)).investmentTransfers;
    };

    const transferencia = await app.inject({
      method: 'POST',
      url: '/transactions/transfers',
      headers: authHeader(user.token),
      payload: { fromAccountId: corrente, toAccountId: corretora, amount: 1000, date: hoje },
    });
    expect(transferencia.statusCode).toBe(201);

    return { user, id, corrente, corretora, hoje, patrimonio, futuro };
  }

  it('WEA-03: o resgate volta para o caixa da corretora, sem mudar o patrimonio nem o Futuro', async () => {
    const { user, id, corretora, hoje, patrimonio, futuro } = await cenarioCorretora();
    await movimentar(user, id, { kind: 'contribution', amount: 1000, account_id: corretora, occurred_at: hoje });
    const antes = await patrimonio();
    expect(antes.saldos[corretora]).toBe(0);

    const resgate = await movimentar(user, id, { kind: 'withdrawal', amount: 400, account_id: corretora, occurred_at: hoje });
    expect(resgate.statusCode).toBe(201);

    const depois = await patrimonio();
    expect(depois.saldos[corretora]).toBe(400);
    expect(depois.total).toBe(antes.total);
    expect(await futuro()).toBe(1000);
    expect(await prisma.transaction.findFirstOrThrow({ where: { investmentMovementId: resgate.json().movement.id } })).toMatchObject({
      accountId: corretora,
      type: 'income',
      excludedFromTotals: true,
    });
  });

  it('WEA-03: desfazer pelo movimento apaga a ponta da corretora e devolve o caixa, sem residuo', async () => {
    const { user, id, corretora, hoje, patrimonio, futuro } = await cenarioCorretora();
    const inicial = await patrimonio();
    const aporte = await movimentar(user, id, { kind: 'contribution', amount: 600, account_id: corretora, occurred_at: hoje });
    expect(aporte.statusCode).toBe(201);
    expect((await patrimonio()).saldos[corretora]).toBe(400);

    const desfazer = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}/movements/${aporte.json().movement.id}`,
      headers: authHeader(user.token),
    });

    expect(desfazer.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { investmentMovementId: aporte.json().movement.id } })).toBe(0);
    expect(await prisma.investmentMovement.count({ where: { investmentId: id } })).toBe(0);
    const depois = await patrimonio();
    expect(depois.saldos[corretora]).toBe(1000);
    expect(depois.total).toBe(inicial.total);
    expect(await futuro()).toBe(1000);
    expect((await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json()).toMatchObject({ amount: 1000, currentValue: 1000 });
  });

  it('recusa aporte e resgate com conta arquivada (400): o resumo ignora a conta e o patrimonio subiria sem a ponta', async () => {
    const { user, id, corretora, hoje } = await cenarioCorretora();
    await prisma.account.update({ where: { id: corretora }, data: { archivedAt: new Date() } });

    for (const kind of ['contribution', 'withdrawal'] as const) {
      const res = await movimentar(user, id, { kind, amount: 100, account_id: corretora, occurred_at: hoje });
      expect(res.statusCode).toBe(400);
    }

    expect(await prisma.investmentMovement.count({ where: { investmentId: id } })).toBe(0);
    expect(await prisma.transaction.count({ where: { investmentMovementId: { not: null } } })).toBe(0);
    expect((await app.inject({ method: 'GET', url: `/investments/${id}`, headers: authHeader(user.token) })).json()).toMatchObject({ amount: 1000, currentValue: 1000 });
  });
});
