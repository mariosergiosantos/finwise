jest.mock('../lib/admin-session-revocation', () => ({ isAdminTokenRevoked: jest.fn().mockResolvedValue(false) }));

import { isAdminTokenRevoked } from '../lib/admin-session-revocation';
import { verifyAdminJWT, requireSuperAdmin } from './verify-admin-jwt';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('verifyAdminJWT', () => {
  it('permite quando role de admin válido', async () => {
    const request: any = { jwtVerify: jest.fn().mockResolvedValue(undefined), user: { sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com' } };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejeita 403 quando role ausente ou inválido', async () => {
    const request: any = { jwtVerify: jest.fn().mockResolvedValue(undefined), user: { sub: 'u1' } };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Acesso negado: role de admin inválido' });
  });

  it('rejeita 401 quando o token foi emitido antes de encerrar as sessoes', async () => {
    (isAdminTokenRevoked as jest.Mock).mockResolvedValueOnce(true);
    const request: any = { jwtVerify: jest.fn().mockResolvedValue(undefined), user: { sub: 'a1', role: 'SUPPORT', email: 'a@x.com', iat: 10 } };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(isAdminTokenRevoked).toHaveBeenCalledWith('a1', 10);
    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita 401 quando jwtVerify falha', async () => {
    const request: any = { jwtVerify: jest.fn().mockRejectedValue(new Error('expired')) };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Token de admin inválido ou expirado' });
  });
});

describe('requireSuperAdmin', () => {
  it('permite SUPERADMIN', async () => {
    const reply = makeReply();
    await requireSuperAdmin({ user: { role: 'SUPERADMIN' } } as any, reply);
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejeita 403 para não-SUPERADMIN', async () => {
    const reply = makeReply();
    await requireSuperAdmin({ user: { role: 'SUPPORT' } } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Acesso negado: requer role SUPERADMIN' });
  });
});
