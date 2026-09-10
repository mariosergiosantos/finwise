import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { seedAdmin, loginAdmin, authHeader } from './helpers/auth';

describe('Jornada: Autenticação de administrador', () => {
  let app: FastifyInstance;
  let prisma: PrismaClient;

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  it('faz login com credenciais válidas e emite access + refresh token', async () => {
    const admin = await seedAdmin(prisma, { role: 'SUPERADMIN' });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: admin.email, password: admin.password },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(typeof body.accessToken).toBe('string');
    expect(body.refreshToken).toBeUndefined();
    expect(body.admin).toMatchObject({ id: admin.id, email: admin.email, role: 'SUPERADMIN' });

    const setCookieHeader = response.headers['set-cookie'];
    const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : (setCookieHeader ?? '');
    expect(cookieStr).toContain('admin_refresh_token=');
    expect(cookieStr).toContain('HttpOnly');

    // login persiste auditoria + atualiza lastLoginAt
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'auth.login', adminId: admin.id } });
    expect(audit).not.toBeNull();
    const stored = await prisma.adminUser.findUnique({ where: { id: admin.id } });
    expect(stored?.lastLoginAt).not.toBeNull();
  });

  it('rejeita login com senha incorreta (401) sem gravar lastLoginAt', async () => {
    const admin = await seedAdmin(prisma);

    const response = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: admin.email, password: 'senha-errada' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().message).toBeDefined();
    const stored = await prisma.adminUser.findUnique({ where: { id: admin.id } });
    expect(stored?.lastLoginAt).toBeNull();
  });

  it('rejeita login de conta inativa (401)', async () => {
    const admin = await seedAdmin(prisma, { isActive: false });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: admin.email, password: admin.password },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rotaciona o refresh token via /refresh e invalida o anterior', async () => {
    const admin = await seedAdmin(prisma);
    const loggedIn = await loginAdmin(app, admin);

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/admin/auth/refresh',
      cookies: { admin_refresh_token: loggedIn.refreshTokenCookie },
    });

    expect(refreshRes.statusCode).toBe(200);
    const body = refreshRes.json();
    expect(typeof body.accessToken).toBe('string');
    expect(body.refreshToken).toBeUndefined();

    const setCookieHeader = refreshRes.headers['set-cookie'];
    const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : (setCookieHeader ?? '');
    const match = cookieStr.match(/admin_refresh_token=([^;]+)/);
    const newRefreshTokenCookie = match?.[1] ?? '';
    expect(newRefreshTokenCookie).not.toBe(loggedIn.refreshTokenCookie);

    // o refresh token anterior foi revogado (single-use)
    const reuse = await app.inject({
      method: 'POST',
      url: '/admin/auth/refresh',
      cookies: { admin_refresh_token: loggedIn.refreshTokenCookie },
    });
    expect(reuse.statusCode).toBe(401);
  });

  it('retorna os dados do admin autenticado em /me', async () => {
    const admin = await seedAdmin(prisma, { role: 'SUPPORT' });
    const loggedIn = await loginAdmin(app, admin);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/auth/me',
      headers: authHeader(loggedIn.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: admin.id, email: admin.email, role: 'SUPPORT', isActive: true });
  });

  it('rejeita /me sem token de admin (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/auth/me' });
    expect(response.statusCode).toBe(401);
  });

  it('faz logout revogando o refresh token', async () => {
    const admin = await seedAdmin(prisma);
    const loggedIn = await loginAdmin(app, admin);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
      headers: authHeader(loggedIn.accessToken),
      cookies: { admin_refresh_token: loggedIn.refreshTokenCookie },
    });
    expect(logoutRes.statusCode).toBe(200);

    // refresh token revogado -> nao pode mais renovar
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/admin/auth/refresh',
      cookies: { admin_refresh_token: loggedIn.refreshTokenCookie },
    });
    expect(refreshRes.statusCode).toBe(401);
  });
});
