import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser } from './helpers/auth';
import { LOGIN_LOCKOUT_THRESHOLD } from '../../lib/login-lockout';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

// Achado 13 (pentest 2026-09-26): o rate limit de /auth/login e por IP; sem um
// contador por conta, um invasor distribuido (varios IPs) tenta senhas
// ilimitadas contra o mesmo e-mail. Este teste prova a trava por conta usando
// o Redis real do harness de integracao (RATE_LIMIT_DISABLED=true desliga o
// limite por IP para isolar o comportamento por conta).
describe('Jornada: trava de login por conta', () => {
  it('bloqueia com 429 apos exceder o limiar de falhas, mesmo variando o IP de origem', async () => {
    const user = await registerUser(app);

    for (let i = 0; i < LOGIN_LOCKOUT_THRESHOLD; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        remoteAddress: `10.0.0.${i + 1}`,
        payload: { email: user.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(400);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '10.0.0.99',
      payload: { email: user.email, password: user.password },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('não afeta outra conta', async () => {
    const user = await registerUser(app);
    const otherUser = await registerUser(app);

    for (let i = 0; i < LOGIN_LOCKOUT_THRESHOLD; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: user.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(400);
    }

    const otherLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: otherUser.email, password: otherUser.password },
    });

    expect(otherLogin.statusCode).toBe(200);
  });

  it('libera a conta apos um login bem-sucedido (reseta o contador de falhas)', async () => {
    const user = await registerUser(app);

    for (let i = 0; i < LOGIN_LOCKOUT_THRESHOLD - 1; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: user.email, password: 'senha-errada' },
      });
      expect(res.statusCode).toBe(400);
    }

    const success = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(success.statusCode).toBe(200);

    const afterSuccess = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'senha-errada' },
    });
    expect(afterSuccess.statusCode).toBe(400);
  });
});
