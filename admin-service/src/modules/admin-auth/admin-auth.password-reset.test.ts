jest.mock('../../lib/admin-prisma', () => ({
  adminPrisma: { adminUser: { findUnique: jest.fn(), update: jest.fn() } },
}));
jest.mock('../../lib/audit', () => ({ logAdminAction: jest.fn() }));
jest.mock('../../lib/redis', () => ({ redis: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../../lib/admin-session-revocation', () => ({
  adminRefreshKey: (jti: string) => `admin:refresh:${jti}`,
  trackAdminRefreshToken: jest.fn(),
  untrackAdminRefreshToken: jest.fn(),
  revokeAllAdminSessions: jest.fn(),
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn() },
}));
jest.mock('../../lib/password-reset-code', () => ({
  RESET_CODE_TTL_SECONDS: 1800,
  RESET_RESEND_COOLDOWN_SECONDS: 60,
  reserveResetCodeSend: jest.fn(),
  storeResetCode: jest.fn(),
  consumeResetCode: jest.fn(),
}));
jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));

import bcrypt from 'bcrypt';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { revokeAllAdminSessions } from '../../lib/admin-session-revocation';
import { notificationServiceClient } from '../../lib/notification-service.client';
import { consumeResetCode, reserveResetCodeSend, storeResetCode } from '../../lib/password-reset-code';
import { AdminAuthService } from './admin-auth.service';

const findUnique = adminPrisma.adminUser.findUnique as jest.Mock;
const update = adminPrisma.adminUser.update as jest.Mock;
const sendEmail = notificationServiceClient.sendTransactionalEmail as jest.Mock;
const admin = { id: 'admin-1', email: 'ana@finwise.com', isActive: true, role: 'SUPPORT', passwordHash: 'h' };

const service = new AdminAuthService();

beforeEach(() => jest.resetAllMocks());

describe('AdminAuthService.requestPasswordReset', () => {
  it('retorna o limite sem consultar o banco', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ limited: true, reason: 'cooldown', retryAfter: 30 });

    await expect(service.requestPasswordReset('ana@finwise.com')).resolves.toEqual({
      limited: true, reason: 'cooldown', retryAfter: 30,
    });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('aceita em silencio para e-mail inexistente ou admin inativo', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...admin, isActive: false });

    await expect(service.requestPasswordReset('x@finwise.com')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
    await expect(service.requestPasswordReset('ana@finwise.com')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
    expect(storeResetCode).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('grava o codigo e envia o e-mail para admin ativo', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    findUnique.mockResolvedValue(admin);
    (storeResetCode as jest.Mock).mockResolvedValue({ code: '424242' });

    await expect(service.requestPasswordReset(' ana@finwise.com ')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
    expect(findUnique).toHaveBeenCalledWith({ where: { email: 'ana@finwise.com' } });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      recipient: 'ana@finwise.com',
      templateKey: 'password-reset-code',
      templateData: { displayName: 'ana', code: '424242', expiresInMinutes: 30, product: 'FinWise Admin' },
    }));
  });

  it('retorna unavailable quando o codigo nao pode ser gravado', async () => {
    (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
    findUnique.mockResolvedValue(admin);
    (storeResetCode as jest.Mock).mockResolvedValue({ unavailable: true });

    await expect(service.requestPasswordReset('ana@finwise.com')).resolves.toEqual({ unavailable: true });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('AdminAuthService.resetPasswordWithCode', () => {
  it('retorna invalidCode e unavailable vindos do Redis', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValueOnce({ invalid: true }).mockResolvedValueOnce({ unavailable: true });

    await expect(service.resetPasswordWithCode('ana@finwise.com', '000000', 'NovaSenha1')).resolves.toEqual({ invalidCode: true });
    await expect(service.resetPasswordWithCode('ana@finwise.com', '000000', 'NovaSenha1')).resolves.toEqual({ unavailable: true });
    expect(update).not.toHaveBeenCalled();
  });

  it('recusa quando o admin foi desativado depois do pedido', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'admin-1' });
    findUnique.mockResolvedValue({ ...admin, isActive: false });

    await expect(service.resetPasswordWithCode('ana@finwise.com', '123456', 'NovaSenha1')).resolves.toEqual({ invalidCode: true });
    expect(update).not.toHaveBeenCalled();
  });

  it('troca a senha, encerra as sessoes, audita e envia o aviso', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'admin-1' });
    findUnique.mockResolvedValue(admin);
    (bcrypt.hash as jest.Mock).mockResolvedValue('novo-hash');

    await expect(service.resetPasswordWithCode('ana@finwise.com', '123456', 'NovaSenha1', '10.0.0.1')).resolves.toEqual({ ok: true });

    expect(bcrypt.hash).toHaveBeenCalledWith('NovaSenha1', 12);
    expect(update).toHaveBeenCalledWith({ where: { id: 'admin-1' }, data: { passwordHash: 'novo-hash' } });
    expect(revokeAllAdminSessions).toHaveBeenCalledWith('admin-1');
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      adminId: 'admin-1',
      action: 'auth.password_recovered',
      payload: { sessionsRevoked: true },
      ipAddress: '10.0.0.1',
    }));
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      templateKey: 'password-changed',
      templateData: expect.objectContaining({ product: 'FinWise Admin' }),
    }));
  });

  it('conclui e registra na auditoria quando nao consegue encerrar as sessoes', async () => {
    (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'admin-1' });
    findUnique.mockResolvedValue(admin);
    (bcrypt.hash as jest.Mock).mockResolvedValue('novo-hash');
    (revokeAllAdminSessions as jest.Mock).mockRejectedValue(new Error('redis down'));

    await expect(service.resetPasswordWithCode('ana@finwise.com', '123456', 'NovaSenha1')).resolves.toEqual({ ok: true });
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ payload: { sessionsRevoked: false } }));
    expect(sendEmail).toHaveBeenCalled();
  });
});
