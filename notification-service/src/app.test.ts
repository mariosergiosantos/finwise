jest.mock('./modules/notifications/notifications.service', () => ({
  notificationService: {
    createNotification: jest.fn(),
    getNotification: jest.fn(),
  },
}));

import { app } from './app';
import { notificationService } from './modules/notifications/notifications.service';
import { internalServiceHeader } from './test/integration/helpers/auth';

// core-finance-service e um dos emissores reais permitidos em /internal/notifications
// (ver notifications.routes.ts). Antes, este header era autoassinado como
// 'notification-service' — um emissor que nunca chama a si mesmo em producao —,
// o que só funcionava por o guard de allowlist ainda não existir.
const validServiceHeader = internalServiceHeader('core-finance-service');

// Nenhuma rota atual do servico aceita corpo opcional (o unico POST exige schema com campos
// obrigatorios), mas o parser e uma configuracao da app inteira: uma rota de teste basta pra
// provar que ele nao rejeita corpo vazio antes mesmo de chegar no handler. Registrada aqui, no
// escopo do modulo — antes de qualquer `app.inject` (que deixa a instancia pronta e trava
// novas rotas) e antes do `app.close()` no `afterAll` de baixo.
app.post('/__test-empty-body', async (request, reply) => {
  reply.send({ receivedBody: request.body });
});

describe('app routes', () => {
  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects internal notification creation without service token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      payload: { channel: 'EMAIL', recipient: 'user@test.com', subject: 'Hi', body: 'Body' },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403) even with a valid internal JWT', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('ai-service'),
      payload: { channel: 'EMAIL', recipient: 'user@test.com', subject: 'Hi', body: 'Body' },
    });

    expect(response.statusCode).toBe(403);
  });

  it('rejects GET notification status from an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/notifications/35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('queues a valid notification request', async () => {
    (notificationService.createNotification as jest.Mock).mockResolvedValue({
      id: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'QUEUED',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: validServiceHeader,
      payload: { channel: 'EMAIL', recipient: 'user@test.com', subject: 'Hi', body: 'Body' },
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      notificationId: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'QUEUED',
    });
  });

  it('rejects email requests without subject', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: validServiceHeader,
      payload: { channel: 'EMAIL', recipient: 'user@test.com', body: 'Body' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('returns notification status by id', async () => {
    (notificationService.getNotification as jest.Mock).mockResolvedValue({
      id: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'SENT',
      deliveryAttempts: [],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/internal/notifications/35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      headers: validServiceHeader,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'SENT' });
  });

  it('returns 404 for missing notifications', async () => {
    (notificationService.getNotification as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: '/internal/notifications/35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      headers: validServiceHeader,
    });

    expect(response.statusCode).toBe(404);
  });

  it('trata POST sem corpo com Content-Type: application/json como {}', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/__test-empty-body',
      headers: { 'content-type': 'application/json' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ receivedBody: {} });
  });
});
