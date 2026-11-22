jest.mock('../lib/admin-session-revocation', () => ({ isAdminTokenRevoked: jest.fn().mockResolvedValue(false) }));

import { isAdminTokenRevoked } from '../lib/admin-session-revocation';
import Fastify from 'fastify';
import { verifyAdminJWT, requireSuperAdmin, ADMIN_REFRESH_AUDIENCE } from './verify-admin-jwt';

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

  // ADM-01 (auditoria QA 2026-11-21): o refresh token e assinado com o mesmo
  // ADMIN_JWT_SECRET e carrega `role`; sem esta trava ele valia como Bearer em
  // qualquer rota por 30 dias, mesmo depois do logout.
  it('rejeita 401 quando o Bearer e um refresh token (type refresh)', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com', type: 'refresh', jti: 'j1' },
    };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Token de admin inválido ou expirado' });
    expect(isAdminTokenRevoked).not.toHaveBeenCalled();
  });

  it('rejeita 401 quando o token tem a audiencia de refresh', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com', aud: ADMIN_REFRESH_AUDIENCE },
    };
    const reply = makeReply();
    await verifyAdminJWT(request, reply);
    expect(reply.status).toHaveBeenCalledWith(401);

    const requestComLista: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com', aud: ['outra', ADMIN_REFRESH_AUDIENCE] },
    };
    const replyComLista = makeReply();
    await verifyAdminJWT(requestComLista, replyComLista);
    expect(replyComLista.status).toHaveBeenCalledWith(401);
  });

  it('com JWT real: refresh token assinado pelo mesmo segredo nao passa como Bearer', async () => {
    const app = Fastify();
    await app.register(require('@fastify/jwt'), { secret: 'test-jwt-secret-32-chars-minimum!' });
    app.get('/protegida', { onRequest: verifyAdminJWT }, async () => ({ ok: true }));
    await app.ready();

    const access = app.jwt.sign({ sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com' });
    const legacyRefresh = app.jwt.sign({ sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com', type: 'refresh', jti: 'j0' });
    const refresh = app.jwt.sign({
      sub: 'a1', role: 'SUPERADMIN', email: 'a@x.com', type: 'refresh', jti: 'j1', aud: ADMIN_REFRESH_AUDIENCE,
    });

    // O /admin/auth/refresh verifica com o mesmo app.jwt.verify (sem allowedAud):
    // a audiencia nova nao pode quebrar a rotacao.
    expect(app.jwt.verify(refresh)).toMatchObject({ type: 'refresh', aud: ADMIN_REFRESH_AUDIENCE });

    const call = (token: string) =>
      app.inject({ method: 'GET', url: '/protegida', headers: { authorization: `Bearer ${token}` } });
    const ok = await call(access);
    const negadoLegado = await call(legacyRefresh);
    const negado = await call(refresh);
    await app.close();

    expect(ok.statusCode).toBe(200);
    expect(negadoLegado.statusCode).toBe(401);
    expect(negado.statusCode).toBe(401);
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
