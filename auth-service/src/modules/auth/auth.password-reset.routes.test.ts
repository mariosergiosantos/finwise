jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    profile: { findUnique: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock('../../lib/password-reset-code', () => ({
  RESET_CODE_TTL_SECONDS: 1800,
  RESET_RESEND_COOLDOWN_SECONDS: 60,
  reserveResetCodeSend: jest.fn(),
  storeResetCode: jest.fn(),
  consumeResetCode: jest.fn(),
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn() },
}));

import { app } from '../../app';
import { prisma } from '../../lib/prisma';
import { consumeResetCode, reserveResetCodeSend, storeResetCode } from '../../lib/password-reset-code';
import { notificationServiceClient } from '../../lib/notification-service.client';

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => jest.clearAllMocks());

describe('POST /auth/forgot-password', () => {
  it('rejeita e-mail invalido com 400', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'nao-e-email' } });
    expect(res.statusCode).toBe(400);
    expect(reserveResetCodeSend).not.toHaveBeenCalled();
  });

  it('responde 202 e envia o codigo para conta existente', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      id: 'u1', email: 'maria@test.com', deletedAt: null, profile: { displayName: 'Maria' },
    });
    (storeResetCode as jest.Mock).mockResolvedValue({ code: '123456' });

    const res = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'maria@test.com' } });

    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(expect.objectContaining({ resendAvailableIn: 60 }));
    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ templateKey: 'password-reset-code' }),
    );
  });

  it('responde 429 com Retry-After quando o limite por e-mail e atingido', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ limited: true, reason: 'hourly_limit', retryAfter: 1200 });

    const res = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'maria@test.com' } });

    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBe('1200');
    expect(res.json()).toEqual(expect.objectContaining({ reason: 'hourly_limit', retryAfter: 1200 }));
  });
});

describe('POST /auth/reset-password', () => {
  it('rejeita codigo fora do formato e senha fraca com 400', async () => {
    const badCode = await app.inject({
      method: 'POST', url: '/auth/reset-password', payload: { email: 'm@test.com', code: '12', newPassword: 'Nova1234' },
    });
    const weak = await app.inject({
      method: 'POST', url: '/auth/reset-password', payload: { email: 'm@test.com', code: '123456', newPassword: '12345678' },
    });

    expect(badCode.statusCode).toBe(400);
    expect(weak.statusCode).toBe(400);
    expect(consumeResetCode).not.toHaveBeenCalled();
  });

  it('responde 400 para codigo invalido', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValue({ invalid: true });

    const res = await app.inject({
      method: 'POST', url: '/auth/reset-password', payload: { email: 'm@test.com', code: '123456', newPassword: 'Nova1234' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ message: 'Código inválido ou expirado.' });
  });

  it('responde 204 e encerra as sessoes quando o codigo e valido', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'u1' });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'm@test.com', deletedAt: null });
    (prisma.$transaction as jest.Mock).mockResolvedValue([]);

    const res = await app.inject({
      method: 'POST', url: '/auth/reset-password', payload: { email: 'm@test.com', code: '123456', newPassword: 'Nova1234' },
    });

    expect(res.statusCode).toBe(204);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', revoked: false }, data: { revoked: true } });
    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ templateKey: 'password-changed' }),
    );
  });
});
