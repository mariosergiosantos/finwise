// AUTH-02 e AUTH-08: o e-mail e normalizado (trim + minusculas) e a busca ignora a caixa,
// porque contas antigas podem estar gravadas com maiusculas. A corrida de cadastro vira
// "ja existe" em vez de 500.
import { Prisma } from '@prisma/client';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    profile: { upsert: jest.fn(), findUnique: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('../../lib/password-reset-code', () => ({
  RESET_CODE_TTL_SECONDS: 1800,
  RESET_RESEND_COOLDOWN_SECONDS: 60,
  reserveResetCodeSend: jest.fn().mockResolvedValue({ ok: true }),
  storeResetCode: jest.fn().mockResolvedValue({ code: '123456' }),
  consumeResetCode: jest.fn(),
}));
jest.mock('../../lib/email-verification-code', () => ({
  VERIFY_CODE_TTL_SECONDS: 1800,
  VERIFY_RESEND_COOLDOWN_SECONDS: 60,
  reserveVerifyCodeSend: jest.fn().mockResolvedValue({ ok: true }),
  storeVerifyCode: jest.fn().mockResolvedValue({ code: '123456' }),
  consumeVerifyCode: jest.fn(),
}));
jest.mock('../../lib/refresh-grace', () => ({
  reserveRefreshGrace: jest.fn().mockResolvedValue('reserved'),
  readRefreshGrace: jest.fn().mockResolvedValue(null),
  releaseRefreshGrace: jest.fn(),
}));
jest.mock('bcrypt', () => ({ hash: jest.fn().mockResolvedValue('hashed'), compare: jest.fn().mockResolvedValue(true) }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));
jest.mock('../../lib/notify-user', () => ({ notifyUser: jest.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/prisma';
import { AuthService } from './auth.service';

const findFirst = prisma.user.findFirst as jest.Mock;
const create = prisma.user.create as jest.Mock;

const registerInput = {
  email: '  Ana.QA@Example.com ',
  password: 'password123',
  currency: 'BRL',
  termsAcceptedAt: '2026-05-24T00:00:00Z',
};

describe('AuthService e-mail sem distincao de caixa', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService();
    (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
  });

  describe('registerUser', () => {
    it('grava o e-mail aparado e em minusculas', async () => {
      findFirst.mockResolvedValue(null);
      create.mockResolvedValue({ id: 'u1', email: 'ana.qa@example.com' });

      await service.registerUser(registerInput);

      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ email: 'ana.qa@example.com' }),
      }));
    });

    it('detecta conta existente ignorando a caixa (inclusive contas antigas com maiusculas)', async () => {
      findFirst.mockResolvedValue({ id: 'old', email: 'Ana.QA@Example.com' });

      const result = await service.registerUser({ ...registerInput, email: 'ana.qa@example.com' });

      expect(result).toEqual({ alreadyExists: true });
      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { email: { equals: 'ana.qa@example.com', mode: 'insensitive' } },
      }));
      expect(create).not.toHaveBeenCalled();
    });

    it('AUTH-08: cadastro simultaneo que perde a corrida (P2002) vira alreadyExists, nao 500', async () => {
      findFirst.mockResolvedValue(null);
      create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
      );

      await expect(service.registerUser(registerInput)).resolves.toEqual({ alreadyExists: true });
    });

    it('repassa erros que nao sao de unicidade', async () => {
      findFirst.mockResolvedValue(null);
      create.mockRejectedValue(new Error('db down'));

      await expect(service.registerUser(registerInput)).rejects.toThrow('db down');
    });
  });

  describe('loginUser', () => {
    it('acha a conta com o e-mail em outra caixa', async () => {
      findFirst.mockResolvedValue({ id: 'u1', email: 'Ana.QA@Example.com', password: 'h', deletedAt: null });

      const result = await service.loginUser(' ana.qa@example.com ', 'password123');

      expect(result).toEqual(expect.objectContaining({ userId: 'u1' }));
      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { email: { equals: 'ana.qa@example.com', mode: 'insensitive' } },
      }));
    });
  });

  describe('curingas do LIKE no e-mail (_ e %) nao casam com outras contas', () => {
    const escapedWhere = { email: { equals: 'a\\_b\\%@x.com', mode: 'insensitive' } };

    it('cadastro escapa _ e % na checagem de e-mail existente e grava o e-mail literal', async () => {
      findFirst.mockResolvedValue(null);
      create.mockResolvedValue({ id: 'u1', email: 'a_b%@x.com' });

      await service.registerUser({ ...registerInput, email: 'a_b%@x.com' });

      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: escapedWhere }));
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ email: 'a_b%@x.com' }),
      }));
    });

    it('login escapa _ e %', async () => {
      findFirst.mockResolvedValue(null);

      await service.loginUser('a_b%@x.com', 'password123');

      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: escapedWhere }));
    });

    it('recuperacao de senha escapa _ e %', async () => {
      findFirst.mockResolvedValue(null);

      await service.requestPasswordReset('a_b%@x.com');

      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: escapedWhere }));
    });

    it('getInternalUserByEmail escapa _ e %', async () => {
      findFirst.mockResolvedValue(null);

      await service.getInternalUserByEmail('a_b%@x.com');

      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: escapedWhere }));
    });
  });

  describe('getInternalUserByEmail', () => {
    it('busca ignorando a caixa (convite familiar)', async () => {
      findFirst.mockResolvedValue({ id: 'u1', email: 'Ana.QA@Example.com' });

      await service.getInternalUserByEmail('ANA.QA@example.com');

      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { email: { equals: 'ana.qa@example.com', mode: 'insensitive' } },
      }));
    });
  });
});
