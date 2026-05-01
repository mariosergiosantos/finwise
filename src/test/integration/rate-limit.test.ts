import { app } from '../../app';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
  },
}));

describe('Rate Limiting Integration', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should return 429 Too Many Requests after 5 attempts to /auth/login', async () => {
    // 5 allowed requests
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'notfound@example.com',
          password: 'password123'
        }
      });
      if (res.statusCode !== 400) {
        console.log("UNEXPECTED STATUS:", res.statusCode, res.payload);
      }
      expect(res.statusCode).toBe(400);
    }

    // 6th request should hit rate limit
    const rateLimitRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'notfound@example.com',
        password: 'password123'
      }
    });

    expect(rateLimitRes.statusCode).toBe(429);
    const json = JSON.parse(rateLimitRes.payload);
    expect(json.error).toBe('Too Many Requests');
    expect(json.message).toContain('Muitas requisições. Tente novamente em:');
  });

  it('should not limit open requests on global level to /health', async () => {
    // Several allowed requests to a non-limited endpoint
    for (let i = 0; i < 10; i++) {
      const res = await app.inject({
        method: 'GET',
        url: '/health',
      });
      expect(res.statusCode).toBe(200);
    }
  });
});
