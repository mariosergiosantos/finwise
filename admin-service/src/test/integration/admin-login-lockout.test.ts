import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { seedAdmin } from './helpers/auth';
import { ADMIN_LOGIN_LOCKOUT_THRESHOLD } from '../../lib/login-lockout';

// Achado 13 (pentest 2026-09-26): o rate limit de /admin/auth/login e por IP; sem
// um contador por conta, um invasor distribuido (varios IPs) tenta senhas
// ilimitadas contra a mesma conta de admin. Este teste prova a trava por conta
// usando o Redis real do harness de integracao.
describe('Jornada: trava de login por conta (admin)', () => {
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

  it('bloqueia com 429 apos exceder o limiar de falhas, mesmo variando o IP de origem', async () => {
    const admin = await seedAdmin(prisma);

    for (let i = 0; i < ADMIN_LOGIN_LOCKOUT_THRESHOLD; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        remoteAddress: `10.0.1.${i + 1}`,
        payload: { email: admin.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(401);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      remoteAddress: '10.0.1.99',
      payload: { email: admin.email, password: admin.password },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('não afeta outra conta de admin', async () => {
    const admin = await seedAdmin(prisma);
    const otherAdmin = await seedAdmin(prisma);

    for (let i = 0; i < ADMIN_LOGIN_LOCKOUT_THRESHOLD; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        payload: { email: admin.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(401);
    }

    const otherLogin = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: otherAdmin.email, password: otherAdmin.password },
    });

    expect(otherLogin.statusCode).toBe(200);
  });

  it('libera a conta apos um login bem-sucedido (reseta o contador de falhas)', async () => {
    const admin = await seedAdmin(prisma);

    for (let i = 0; i < ADMIN_LOGIN_LOCKOUT_THRESHOLD - 1; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        payload: { email: admin.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(401);
    }

    const success = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: admin.email, password: admin.password },
    });
    expect(success.statusCode).toBe(200);

    const afterSuccess = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: admin.email, password: 'senha-errada' },
    });
    expect(afterSuccess.statusCode).toBe(401);
  });
});
