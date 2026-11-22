jest.mock('../../lib/token-revocation', () => ({ isUserRevoked: jest.fn() }));
jest.mock('../../lib/auth-service.client', () => ({ getInternalUserConsent: jest.fn() }));
jest.mock('../../lib/billing-service.client', () => ({ billingFeatureGateClient: { getSubscriptionInfo: jest.fn() } }));
jest.mock('./chat-limits', () => ({
  reserveDailyQuota: jest.fn(),
  refundQuota: jest.fn(),
  acquireTurnLock: jest.fn(),
  releaseTurnLock: jest.fn(),
}));
jest.mock('./chat.service', () => ({ chatService: { runTurn: jest.fn() } }));
jest.mock('./chat.repository', () => ({
  chatRepository: {
    listConversations: jest.fn(),
    findConversation: jest.fn(),
    listMessages: jest.fn(),
    deleteConversation: jest.fn(),
    deleteAll: jest.fn(),
  },
}));

import { randomUUID } from 'node:crypto';
import { app } from '../../app';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { isUserRevoked } from '../../lib/token-revocation';
import { acquireTurnLock, refundQuota, releaseTurnLock, reserveDailyQuota } from './chat-limits';
import { ChatError, ChatTimeoutError, ChatUnavailableError, ConversationNotFoundError, markAiConsumed } from './chat.errors';
import { chatRepository } from './chat.repository';
import { chatService } from './chat.service';

const mocks = {
  revoked: isUserRevoked as jest.Mock,
  consent: getInternalUserConsent as jest.Mock,
  subscription: billingFeatureGateClient.getSubscriptionInfo as jest.Mock,
  reserve: reserveDailyQuota as jest.Mock,
  refund: refundQuota as jest.Mock,
  acquire: acquireTurnLock as jest.Mock,
  release: releaseTurnLock as jest.Mock,
  runTurn: chatService.runTurn as jest.Mock,
  repo: chatRepository as unknown as Record<string, jest.Mock>,
};

const reservation = { allowed: true, key: 'quota-key', retryAfterSeconds: 0 };
const turnResult = { conversationId: 'conv-1', message: { id: 'm1', role: 'assistant', content: 'oi' }, meta: { steps: 0 } };

// Cada teste usa um usuário novo: o rate limit por usuário (em memória) não vaza entre eles.
const newUser = () => randomUUID();
const bearer = (userId: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}` });
const post = (userId: string, body: unknown) => app.inject({ method: 'POST', url: '/ai-chat/messages', headers: bearer(userId), payload: body as Record<string, unknown> });

beforeAll(async () => {
  await app.ready();
});

beforeEach(() => {
  jest.resetAllMocks();
  mocks.revoked.mockResolvedValue(false);
  mocks.consent.mockResolvedValue({ aiProcessing: true });
  mocks.subscription.mockResolvedValue({ features: [{ featureKey: 'ai_chat', limit: null }, { featureKey: 'wealth_management', limit: null }] });
  mocks.reserve.mockResolvedValue(reservation);
  mocks.acquire.mockResolvedValue('lock-token');
  mocks.refund.mockResolvedValue(undefined);
  mocks.release.mockResolvedValue(undefined);
  mocks.runTurn.mockResolvedValue(turnResult);
});

afterAll(async () => {
  await app.close();
});

describe('POST /ai-chat/messages', () => {
  it('exige o JWT do usuário (401) e valida o corpo (400)', async () => {
    expect((await app.inject({ method: 'POST', url: '/ai-chat/messages', payload: { content: 'oi' } })).statusCode).toBe(401);

    const user = newUser();
    expect((await post(user, { content: '   ' })).statusCode).toBe(400);
    expect((await post(user, { content: 'x'.repeat(1001) })).statusCode).toBe(400);
    expect((await post(user, { content: 'oi', scope: 'todos' })).statusCode).toBe(400);
    expect((await post(user, { content: 'oi', conversationId: 'nao-uuid' })).statusCode).toBe(400);
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('responde 200 com a resposta, usando o usuário do JWT e os recursos do plano', async () => {
    const user = newUser();

    const response = await post(user, { content: '  quanto gastei?  ', scope: 'family', conversationId: '11111111-1111-4111-8111-111111111111' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(turnResult);
    expect(mocks.runTurn).toHaveBeenCalledWith({
      userId: user,
      conversationId: '11111111-1111-4111-8111-111111111111',
      content: 'quanto gastei?',
      scope: 'family',
      features: new Set(['ai_chat', 'wealth_management']),
    });
    expect(mocks.release).toHaveBeenCalledWith(user, 'lock-token');
    expect(mocks.refund).not.toHaveBeenCalled();
  });

  it('usa a visão self quando o front não informa o escopo', async () => {
    await post(newUser(), { content: 'oi' });
    expect(mocks.runTurn.mock.calls[0][0]).toMatchObject({ scope: 'self', conversationId: undefined });
  });

  it('sem o recurso ai_chat no plano responde 402 no formato do front, antes de qualquer custo', async () => {
    mocks.subscription.mockResolvedValue({ features: [{ featureKey: 'ai_categorization', limit: null }] });

    const response = await post(newUser(), { content: 'oi' });

    expect(response.statusCode).toBe(402);
    expect(response.json()).toMatchObject({ featureKey: 'ai_chat', upgradeHint: expect.any(String), message: expect.stringContaining('planos pagos') });
    expect(mocks.consent).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('billing fora do ar: 503 (fail-closed)', async () => {
    mocks.subscription.mockRejectedValue(new Error('billing down'));
    expect((await post(newUser(), { content: 'oi' })).statusCode).toBe(503);
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('sem consentimento de IA responde 403 com o código que o front já trata; auth fora do ar: 503', async () => {
    mocks.consent.mockResolvedValue({ aiProcessing: false });
    const denied = await post(newUser(), { content: 'oi' });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('AI_PROCESSING_DISABLED');

    mocks.consent.mockRejectedValue(new Error('auth down'));
    expect((await post(newUser(), { content: 'oi' })).statusCode).toBe(503);

    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('cota diária esgotada: 429 com Retry-After, sem rodar a IA', async () => {
    mocks.reserve.mockResolvedValue({ allowed: false, key: 'quota-key', retryAfterSeconds: 4321 });

    const response = await post(newUser(), { content: 'oi' });

    expect(response.statusCode).toBe(429);
    expect(response.headers['retry-after']).toBe('4321');
    expect(response.json().code).toBe('CHAT_DAILY_LIMIT');
    expect(mocks.acquire).not.toHaveBeenCalled();
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('pergunta anterior em andamento: 409 e devolve a cota reservada', async () => {
    mocks.acquire.mockResolvedValue(null);

    const response = await post(newUser(), { content: 'oi' });

    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe('CHAT_BUSY');
    expect(mocks.refund).toHaveBeenCalledWith(reservation);
    expect(mocks.runTurn).not.toHaveBeenCalled();
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('Redis fora do ar: 503 e devolve a cota se já tinha reservado', async () => {
    mocks.reserve.mockRejectedValue(new Error('redis down'));
    expect((await post(newUser(), { content: 'oi' })).statusCode).toBe(503);

    mocks.reserve.mockResolvedValue(reservation);
    mocks.acquire.mockRejectedValue(new Error('redis down'));
    expect((await post(newUser(), { content: 'oi' })).statusCode).toBe(503);
    expect(mocks.refund).toHaveBeenCalledWith(reservation);

    mocks.refund.mockRejectedValue(new Error('redis down'));
    expect((await post(newUser(), { content: 'oi' })).statusCode).toBe(503);
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it.each([
    [new ConversationNotFoundError(), 404, 'CONVERSATION_NOT_FOUND'],
    [new ChatUnavailableError(), 503, 'CHAT_UNAVAILABLE'],
    [new ChatTimeoutError(), 504, 'CHAT_TIMEOUT'],
    [new ChatError('sem código', 418), 418, undefined],
  ])('erro do turno (%p): devolve %i, reembolsa a cota e solta a trava', async (error, status, code) => {
    mocks.runTurn.mockRejectedValue(error);
    const user = newUser();

    const response = await post(user, { content: 'oi' });

    expect(response.statusCode).toBe(status);
    expect(response.json().code).toBe(code);
    expect(mocks.refund).toHaveBeenCalledWith(reservation);
    expect(mocks.release).toHaveBeenCalledWith(user, 'lock-token');
  });

  it.each([
    ['ChatError', () => new ChatUnavailableError()],
    ['erro inesperado', () => new Error('db caiu')],
  ])('%s depois de a IA já ter respondido: NÃO devolve a cota (o custo foi gasto), mas solta a trava', async (_name, make) => {
    const error = make();
    markAiConsumed(error);
    mocks.runTurn.mockRejectedValue(error);
    const user = newUser();

    const response = await post(user, { content: 'oi' });

    expect(response.statusCode).toBe(error instanceof ChatError ? 503 : 500);
    expect(mocks.refund).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalledWith(user, 'lock-token');
  });

  it('erro inesperado: 500 genérico (sem vazar detalhes), cota devolvida, falhas ao soltar a trava são ignoradas', async () => {
    mocks.runTurn.mockRejectedValue(new Error('segredo interno'));
    mocks.refund.mockRejectedValue(new Error('redis down'));
    mocks.release.mockRejectedValue(new Error('redis down'));

    const response = await post(newUser(), { content: 'oi' });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('segredo');
  });

  it('o limite de perguntas por minuto é por USUÁRIO, não por IP', async () => {
    const heavy = newUser();
    const other = newUser();

    for (let i = 0; i < 10; i++) expect((await post(heavy, { content: 'oi' })).statusCode).toBe(200);

    expect((await post(heavy, { content: 'oi' })).statusCode).toBe(429);
    // mesmo IP (127.0.0.1 no inject), outro usuário: não é afetado
    expect((await post(other, { content: 'oi' })).statusCode).toBe(200);
  });
});

describe('histórico de conversas', () => {
  it('todas as rotas exigem o JWT', async () => {
    for (const [method, url] of [
      ['GET', '/ai-chat/conversations'],
      ['GET', `/ai-chat/conversations/${randomUUID()}/messages`],
      ['DELETE', `/ai-chat/conversations/${randomUUID()}`],
      ['DELETE', '/ai-chat/conversations'],
    ] as const) {
      expect((await app.inject({ method, url })).statusCode).toBe(401);
    }
  });

  it('lista só as conversas do usuário do JWT', async () => {
    const user = newUser();
    mocks.repo.listConversations.mockResolvedValue([{ id: 'c1', title: 'Gastos' }]);

    const response = await app.inject({ method: 'GET', url: '/ai-chat/conversations', headers: bearer(user) });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ conversations: [{ id: 'c1', title: 'Gastos' }] });
    expect(mocks.repo.listConversations).toHaveBeenCalledWith(user);
  });

  it('mensagens: 200 da conversa do usuário, 404 de conversa alheia, 400 de id inválido', async () => {
    const user = newUser();
    const id = randomUUID();
    mocks.repo.findConversation.mockResolvedValueOnce({ id });
    mocks.repo.listMessages.mockResolvedValue([{ id: 'm1', role: 'user', content: 'oi' }]);

    const ok = await app.inject({ method: 'GET', url: `/ai-chat/conversations/${id}/messages`, headers: bearer(user) });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ messages: [{ id: 'm1', role: 'user', content: 'oi' }] });
    expect(mocks.repo.findConversation).toHaveBeenCalledWith(user, id);

    mocks.repo.findConversation.mockResolvedValueOnce(null);
    const missing = await app.inject({ method: 'GET', url: `/ai-chat/conversations/${id}/messages`, headers: bearer(user) });
    expect(missing.statusCode).toBe(404);
    expect(mocks.repo.listMessages).toHaveBeenCalledTimes(1);

    expect((await app.inject({ method: 'GET', url: '/ai-chat/conversations/nao-uuid/messages', headers: bearer(user) })).statusCode).toBe(400);
  });

  it('apaga uma conversa (204), 404 se não é do usuário, e todo o histórico', async () => {
    const user = newUser();
    const id = randomUUID();

    mocks.repo.deleteConversation.mockResolvedValueOnce(1);
    const ok = await app.inject({ method: 'DELETE', url: `/ai-chat/conversations/${id}`, headers: bearer(user) });
    expect(ok.statusCode).toBe(204);
    expect(mocks.repo.deleteConversation).toHaveBeenCalledWith(user, id);

    mocks.repo.deleteConversation.mockResolvedValueOnce(0);
    expect((await app.inject({ method: 'DELETE', url: `/ai-chat/conversations/${id}`, headers: bearer(user) })).statusCode).toBe(404);

    mocks.repo.deleteAll.mockResolvedValue(3);
    const all = await app.inject({ method: 'DELETE', url: '/ai-chat/conversations', headers: bearer(user) });
    expect(all.statusCode).toBe(200);
    expect(all.json()).toEqual({ deleted: 3 });
    expect(mocks.repo.deleteAll).toHaveBeenCalledWith(user);
  });
});
