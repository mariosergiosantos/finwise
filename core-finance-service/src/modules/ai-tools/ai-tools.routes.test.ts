const serviceMocks = {
  overview: jest.fn(),
  searchTransactions: jest.fn(),
  aggregateTransactions: jest.fn(),
  categories: jest.fn(),
  budgets: jest.fn(),
  goals: jest.fn(),
  accounts: jest.fn(),
  creditCards: jest.fn(),
  recurring: jest.fn(),
};

const portfolioMocks = { investments: jest.fn(), financings: jest.fn() };

jest.mock('./ai-tools.service', () => ({ ...jest.requireActual('./ai-tools.service'), aiToolsService: serviceMocks }));
jest.mock('./ai-tools.portfolio.service', () => ({ portfolioAiToolsService: portfolioMocks }));

const resolveDataScopeMock = jest.fn();
jest.mock('../../lib/data-scope', () => ({
  ...jest.requireActual('../../lib/data-scope'),
  resolveDataScope: (...args: unknown[]) => resolveDataScopeMock(...args),
}));

import { randomUUID } from 'node:crypto';
import { app } from '../../app';
import { internalServiceHeader } from '../../test/integration/helpers/auth';

const userId = randomUUID();
const memberId = randomUUID();
const scope = { requesterId: userId, mode: 'self', sharedOwnerIds: [], includeOwn: true };

const allMocks = { ...serviceMocks, ...portfolioMocks };

const routes: Array<{ url: string; method: keyof typeof allMocks; body: Record<string, unknown> }> = [
  { url: '/overview', method: 'overview', body: { period: 'last_3_months' } },
  { url: '/transactions/search', method: 'searchTransactions', body: { category: 'Mercado', limit: 5 } },
  { url: '/transactions/aggregate', method: 'aggregateTransactions', body: { groupBy: 'category', topN: 3 } },
  { url: '/categories', method: 'categories', body: { kind: 'expense' } },
  { url: '/budgets', method: 'budgets', body: { month: 3, year: 2026 } },
  { url: '/goals', method: 'goals', body: { status: 'active' } },
  { url: '/accounts', method: 'accounts', body: {} },
  { url: '/credit-cards', method: 'creditCards', body: { account: 'roxo' } },
  { url: '/recurring', method: 'recurring', body: {} },
  { url: '/investments', method: 'investments', body: { groupBy: 'institution' } },
  { url: '/financings', method: 'financings', body: { status: 'paid_off' } },
];

const post = (url: string, body: unknown, issuer: string | null = 'ai-service') =>
  app.inject({
    method: 'POST',
    url: `/internal/ai-tools${url}`,
    headers: issuer ? internalServiceHeader(issuer) : {},
    payload: body as Record<string, unknown>,
  });

beforeAll(async () => {
  await app.ready();
});

beforeEach(() => {
  jest.resetAllMocks();
  resolveDataScopeMock.mockResolvedValue(scope);
  for (const mock of Object.values(allMocks)) mock.mockResolvedValue({ ok: true });
});

afterAll(async () => {
  await app.close();
});

describe.each(routes)('POST /internal/ai-tools$url', ({ url, method, body }) => {
  it('exige o token de serviço (401) e o emissor ai-service (403)', async () => {
    expect((await post(url, { userId, ...body }, null)).statusCode).toBe(401);
    expect((await post(url, { userId, ...body }, 'billing-service')).statusCode).toBe(403);
    expect(allMocks[method]).not.toHaveBeenCalled();
    expect(resolveDataScopeMock).not.toHaveBeenCalled();
  });

  it('rejeita userId ausente ou inválido (400) antes de tocar nos dados', async () => {
    expect((await post(url, body)).statusCode).toBe(400);
    expect((await post(url, { userId: 'nao-uuid', ...body })).statusCode).toBe(400);
    expect(allMocks[method]).not.toHaveBeenCalled();
  });

  it('rejeita scope fora do formato self | family | uuid (400)', async () => {
    expect((await post(url, { userId, scope: 'todos', ...body })).statusCode).toBe(400);
    expect(resolveDataScopeMock).not.toHaveBeenCalled();
  });

  it('resolve o escopo no servidor e chama o service com ele', async () => {
    const response = await post(url, { userId, scope: memberId, ...body });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(resolveDataScopeMock).toHaveBeenCalledWith(userId, memberId);
    expect(allMocks[method].mock.calls[0][0]).toBe(scope);
  });

  it('usa o escopo self quando o pedido não informa scope', async () => {
    await post(url, { userId, ...body });
    expect(resolveDataScopeMock).toHaveBeenCalledWith(userId, 'self');
  });

  it('propaga 403 de membro fora do grupo familiar sem consultar dados', async () => {
    resolveDataScopeMock.mockRejectedValue(Object.assign(new Error('Este usuário não faz parte do seu grupo familiar.'), { statusCode: 403 }));

    const response = await post(url, { userId, scope: memberId, ...body });

    expect(response.statusCode).toBe(403);
    expect(allMocks[method]).not.toHaveBeenCalled();
  });
});

describe('POST /internal/ai-tools/scope (validação prévia do escopo, antes de qualquer custo de IA)', () => {
  it('exige o token de serviço (401) e o emissor ai-service (403)', async () => {
    expect((await post('/scope', { userId, scope: memberId }, null)).statusCode).toBe(401);
    expect((await post('/scope', { userId, scope: memberId }, 'billing-service')).statusCode).toBe(403);
    expect(resolveDataScopeMock).not.toHaveBeenCalled();
  });

  it('rejeita userId e scope inválidos (400)', async () => {
    expect((await post('/scope', { scope: memberId })).statusCode).toBe(400);
    expect((await post('/scope', { userId, scope: 'todos' })).statusCode).toBe(400);
    expect(resolveDataScopeMock).not.toHaveBeenCalled();
  });

  it('resolve o escopo e devolve só o modo (sem dados)', async () => {
    resolveDataScopeMock.mockResolvedValue({ ...scope, mode: 'member', sharedOwnerIds: [memberId] });

    const response = await post('/scope', { userId, scope: memberId });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ mode: 'member' });
    expect(resolveDataScopeMock).toHaveBeenCalledWith(userId, memberId);
  });

  it('membro fora do grupo familiar: 403', async () => {
    resolveDataScopeMock.mockRejectedValue(Object.assign(new Error('Este usuário não faz parte do seu grupo familiar.'), { statusCode: 403 }));

    expect((await post('/scope', { userId, scope: memberId })).statusCode).toBe(403);
  });
});

describe('validação dos argumentos das ferramentas', () => {
  it('limita o tamanho dos filtros e das listas', async () => {
    expect((await post('/transactions/search', { userId, limit: 101 })).statusCode).toBe(400);
    expect((await post('/transactions/search', { userId, text: 'x'.repeat(41) })).statusCode).toBe(400);
    expect((await post('/transactions/search', { userId, minAmount: -1 })).statusCode).toBe(400);
    expect((await post('/transactions/aggregate', { userId, groupBy: 'banana' })).statusCode).toBe(400);
    expect((await post('/transactions/aggregate', { userId, groupBy: 'category', topN: 21 })).statusCode).toBe(400);
    expect((await post('/transactions/aggregate', { userId, groupBy: 'category', period: 'last_100_years' })).statusCode).toBe(400);
    expect((await post('/budgets', { userId, month: 13 })).statusCode).toBe(400);
    expect((await post('/overview', { userId, from: '10/03/2026' })).statusCode).toBe(400);
    expect(serviceMocks.searchTransactions).not.toHaveBeenCalled();
  });

  it('aceita listar até 100 transações', async () => {
    expect((await post('/transactions/search', { userId, limit: 100 })).statusCode).toBe(200);
    expect(serviceMocks.searchTransactions.mock.calls[0][1]).toMatchObject({ limit: 100 });
  });

  it('aplica os padrões (ordenação e limite) e deixa o período para o resolvePeriod', async () => {
    await post('/transactions/search', { userId, from: '2026-07-01', to: '2026-10-31' });
    const args = serviceMocks.searchTransactions.mock.calls[0][1];
    expect(args).toMatchObject({ sortBy: 'date_desc', limit: 10, from: '2026-07-01', to: '2026-10-31' });
    // Sem padrão no schema: assim o resolvePeriod sabe que o período não veio e usa as datas.
    expect(args.period).toBeUndefined();
  });

  it('um erro de período inválido vindo do service vira 400', async () => {
    serviceMocks.overview.mockRejectedValue(Object.assign(new Error('Período "custom" exige "from" e "to".'), { statusCode: 400 }));
    const response = await post('/overview', { userId, period: 'custom' });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toContain('custom');
  });
});

describe('validação dos argumentos das ferramentas de patrimônio', () => {
  it('recusa groupBy e status fora da lista (400) e aplica os padrões', async () => {
    expect((await post('/investments', { userId, groupBy: 'banana' })).statusCode).toBe(400);
    expect((await post('/financings', { userId, status: 'inexistente' })).statusCode).toBe(400);
    expect(portfolioMocks.investments).not.toHaveBeenCalled();
    expect(portfolioMocks.financings).not.toHaveBeenCalled();

    await post('/investments', { userId });
    await post('/financings', { userId });

    expect(portfolioMocks.investments.mock.calls[0][1]).toMatchObject({ groupBy: 'type' });
    expect(portfolioMocks.financings.mock.calls[0][1]).toMatchObject({ status: 'active' });
  });
});
