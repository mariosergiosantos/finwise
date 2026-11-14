jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), update: jest.fn() },
  },
}));
jest.mock('../../lib/email-verification-code', () => ({
  VERIFY_CODE_TTL_SECONDS: 1800,
  VERIFY_RESEND_COOLDOWN_SECONDS: 60,
  reserveVerifyCodeSend: jest.fn(),
  storeVerifyCode: jest.fn(),
  consumeVerifyCode: jest.fn(),
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn() },
}));

import { app } from '../../app';
import { prisma } from '../../lib/prisma';
import { consumeVerifyCode, reserveVerifyCodeSend, storeVerifyCode } from '../../lib/email-verification-code';
import { notificationServiceClient } from '../../lib/notification-service.client';

const USER_ID = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';
const findUnique = prisma.user.findUnique as jest.Mock;
const activeUser = { id: USER_ID, email: 'maria@test.com', deletedAt: null, emailVerifiedAt: null, profile: { displayName: 'Maria' } };

function authHeader() {
  return { authorization: `Bearer ${app.jwt.sign({ sub: USER_ID, email: 'maria@test.com', planType: 'FREE' })}` };
}

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  jest.resetAllMocks();
  // 1a chamada: o hook de autenticacao (usuario ativo); as demais: o service.
  findUnique.mockImplementation(async () => activeUser);
});

describe('POST /auth/email-verification/send', () => {
  it('exige autenticacao', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send' });
    expect(res.statusCode).toBe(401);
  });

  it('envia o codigo por e-mail e responde 202', async () => {
    (reserveVerifyCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    (storeVerifyCode as jest.Mock).mockResolvedValue({ code: '123456' });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });

    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(expect.objectContaining({ resendAvailableIn: 60 }));
    expect(storeVerifyCode).toHaveBeenCalledWith(USER_ID, 'maria@test.com');
    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: 'maria@test.com',
        templateKey: 'email-verification-code',
        templateData: expect.objectContaining({ code: '123456', displayName: 'Maria', expiresInMinutes: 30 }),
      }),
    );
  });

  it('responde 200 sem enviar nada se o e-mail ja esta confirmado', async () => {
    findUnique.mockImplementation(async () => ({ ...activeUser, emailVerifiedAt: new Date() }));

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(expect.objectContaining({ emailVerified: true }));
    expect(reserveVerifyCodeSend).not.toHaveBeenCalled();
    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('responde 429 com Retry-After quando o limite e atingido', async () => {
    (reserveVerifyCodeSend as jest.Mock).mockResolvedValue({ limited: true, reason: 'cooldown', retryAfter: 42 });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });

    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBe('42');
    expect(res.json()).toEqual(expect.objectContaining({ reason: 'cooldown', retryAfter: 42 }));
    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('explica o limite por hora', async () => {
    (reserveVerifyCodeSend as jest.Mock).mockResolvedValue({ limited: true, reason: 'hourly_limit', retryAfter: 1200 });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });

    expect(res.statusCode).toBe(429);
    expect(res.json().message).toContain('5 codigos por hora');
  });

  it('responde 503 quando o Redis esta indisponivel', async () => {
    (reserveVerifyCodeSend as jest.Mock).mockResolvedValue({ unavailable: true });
    const res503 = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });
    expect(res503.statusCode).toBe(503);

    (reserveVerifyCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    (storeVerifyCode as jest.Mock).mockResolvedValue({ unavailable: true });
    const resStore = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });
    expect(resStore.statusCode).toBe(503);
    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('responde 404 se a conta sumiu entre a autenticacao e o envio', async () => {
    findUnique.mockResolvedValueOnce(activeUser).mockResolvedValueOnce(null);

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader() });

    expect(res.statusCode).toBe(404);
  });
});

describe('POST /auth/email-verification/confirm', () => {
  it('exige autenticacao', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', payload: { code: '123456' } });
    expect(res.statusCode).toBe(401);
  });

  it.each(['12345', 'abcdef', '1234567', ''])('rejeita codigo mal formado %p com 400', async (code) => {
    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code } });
    expect(res.statusCode).toBe(400);
    expect(consumeVerifyCode).not.toHaveBeenCalled();
  });

  it('confirma o e-mail com o codigo certo', async () => {
    (consumeVerifyCode as jest.Mock).mockResolvedValue({ ok: true });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code: '123456' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(expect.objectContaining({ emailVerified: true }));
    expect(consumeVerifyCode).toHaveBeenCalledWith(USER_ID, 'maria@test.com', '123456');
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: USER_ID }, data: { emailVerifiedAt: expect.any(Date) } });
  });

  it('responde 400 (nunca 401) com codigo errado ou expirado e nao confirma', async () => {
    (consumeVerifyCode as jest.Mock).mockResolvedValue({ invalid: true });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code: '000000' } });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('invalido ou expirado');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('responde 200 se o e-mail ja estava confirmado, sem consumir codigo', async () => {
    findUnique.mockImplementation(async () => ({ ...activeUser, emailVerifiedAt: new Date() }));

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code: '123456' } });

    expect(res.statusCode).toBe(200);
    expect(consumeVerifyCode).not.toHaveBeenCalled();
  });

  it('responde 503 quando o Redis esta indisponivel', async () => {
    (consumeVerifyCode as jest.Mock).mockResolvedValue({ unavailable: true });

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code: '123456' } });

    expect(res.statusCode).toBe(503);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('responde 404 se a conta sumiu entre a autenticacao e a confirmacao', async () => {
    findUnique.mockResolvedValueOnce(activeUser).mockResolvedValueOnce(null);

    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(), payload: { code: '123456' } });

    expect(res.statusCode).toBe(404);
  });
});
