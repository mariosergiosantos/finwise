import { app } from '../../app';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

// Payload mínimo válido para cada rota (passa na validação Zod)
const LOGIN_PAYLOAD    = { email: 'test@example.com', password: 'password123' };
const REGISTER_PAYLOAD = { email: 'new@example.com',  password: 'password123' };
const REFRESH_PAYLOAD  = { refreshToken: 'a'.repeat(80) };

describe('Rate Limiting Integration', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  // ---------------------------------------------------------------------------
  describe('POST /auth/login — limite de 5 req/10min', () => {
    beforeAll(() => {
      // Usuário não encontrado → 400, sem precisar de outros mocks
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    });

    it('should allow 5 requests and block the 6th with 429', async () => {
      for (let i = 0; i < 5; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/auth/login',
          payload: LOGIN_PAYLOAD,
        });
        expect(res.statusCode).toBe(400);
      }

      const blocked = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: LOGIN_PAYLOAD,
      });

      expect(blocked.statusCode).toBe(429);
      const body = blocked.json();
      expect(body.error).toBe('Too Many Requests');
      expect(body.message).toContain('Muitas requisições. Tente novamente em:');
    });
  });

  // ---------------------------------------------------------------------------
  describe('POST /auth/register — limite de 3 req/hora', () => {
    beforeAll(() => {
      // Usuário já existe → 400, sem precisar de bcrypt ou refreshToken
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing-user' });
    });

    it('should allow 3 requests and block the 4th with 429', async () => {
      for (let i = 0; i < 3; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/auth/register',
          payload: REGISTER_PAYLOAD,
        });
        expect(res.statusCode).toBe(400);
      }

      const blocked = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: REGISTER_PAYLOAD,
      });

      expect(blocked.statusCode).toBe(429);
      const body = blocked.json();
      expect(body.error).toBe('Too Many Requests');
      expect(body.message).toContain('Muitas requisições. Tente novamente em:');
    });
  });

  // ---------------------------------------------------------------------------
  describe('POST /auth/refresh — limite de 10 req/10min', () => {
    beforeAll(() => {
      // Token não encontrado → 401, sem precisar de outros mocks
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);
    });

    it('should allow 10 requests and block the 11th with 429', async () => {
      for (let i = 0; i < 10; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/auth/refresh',
          payload: REFRESH_PAYLOAD,
        });
        expect(res.statusCode).toBe(401);
      }

      const blocked = await app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: REFRESH_PAYLOAD,
      });

      expect(blocked.statusCode).toBe(429);
      const body = blocked.json();
      expect(body.error).toBe('Too Many Requests');
      expect(body.message).toContain('Muitas requisições. Tente novamente em:');
    });
  });

  // ---------------------------------------------------------------------------
  describe('GET /health — sem rate limit global', () => {
    it('should never be blocked regardless of request count', async () => {
      for (let i = 0; i < 15; i++) {
        const res = await app.inject({ method: 'GET', url: '/health' });
        expect(res.statusCode).toBe(200);
      }
    });
  });
});
