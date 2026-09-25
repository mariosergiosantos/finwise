jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('./insights.service', () => ({
  insightsService: { generateInsight: jest.fn(), getRecentInsights: jest.fn() },
}));

import { getInternalUserConsent } from '../../lib/auth-service.client';
import { generateInsightHandler, getInsightsHandler } from './insights.controller';
import { insightsService } from './insights.service';

const getConsent = getInternalUserConsent as jest.Mock;
const generateInsight = insightsService.generateInsight as jest.Mock;
const getRecentInsights = insightsService.getRecentInsights as jest.Mock;

const USER_ID = '22222222-2222-4222-8222-222222222222';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

function makeRequest(overrides: { body?: unknown; query?: unknown }) {
  return {
    body: overrides.body,
    query: overrides.query,
    log: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
  } as any;
}

describe('generateInsightHandler (POST /internal/insights) — bug 15', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    getConsent.mockResolvedValue({ aiProcessing: true });
  });

  it('responde 400 sem userId e não chama consentimento nem o service', async () => {
    const reply = makeReply();

    await generateInsightHandler(
      makeRequest({ body: { type: 'spending_pattern', context: {} } }),
      reply,
    );

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getConsent).not.toHaveBeenCalled();
    expect(generateInsight).not.toHaveBeenCalled();
  });

  it('responde 400 quando userId não é UUID', async () => {
    const reply = makeReply();

    await generateInsightHandler(
      makeRequest({ body: { userId: 'not-a-uuid', type: 'spending_pattern', context: {} } }),
      reply,
    );

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(generateInsight).not.toHaveBeenCalled();
  });

  it('gera o insight quando o body é válido', async () => {
    const reply = makeReply();
    const body = { userId: USER_ID, type: 'spending_pattern', context: { foo: 'bar' } };
    generateInsight.mockResolvedValue({ id: 'i1', userId: USER_ID, type: 'spending_pattern' });

    await generateInsightHandler(makeRequest({ body }), reply);

    expect(getConsent).toHaveBeenCalledWith(USER_ID);
    expect(generateInsight).toHaveBeenCalledWith(body);
    expect(reply.status).toHaveBeenCalledWith(201);
  });
});

describe('getInsightsHandler (GET /internal/insights) — bug 15', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('responde 400 sem userId e não chama o service', async () => {
    const reply = makeReply();

    await getInsightsHandler(makeRequest({ query: {} }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation Error' }));
    expect(getRecentInsights).not.toHaveBeenCalled();
  });

  it('responde 400 quando userId não é UUID', async () => {
    const reply = makeReply();

    await getInsightsHandler(makeRequest({ query: { userId: 'not-a-uuid' } }), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(getRecentInsights).not.toHaveBeenCalled();
  });

  it('devolve os insights do usuário quando userId é um UUID válido', async () => {
    const reply = makeReply();
    getRecentInsights.mockResolvedValue([{ id: 'i1', userId: USER_ID }]);

    await getInsightsHandler(makeRequest({ query: { userId: USER_ID } }), reply);

    expect(getRecentInsights).toHaveBeenCalledWith(USER_ID, undefined, 10);
    expect(reply.status).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({ insights: [{ id: 'i1', userId: USER_ID }] });
  });
});
