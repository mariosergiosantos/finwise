jest.mock('./lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

import { app } from './app';
import { prisma } from './lib/prisma';

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('app.authenticate', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rejects a valid JWT when the user is soft-deleted', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      deletedAt: new Date(),
    });

    const token = app.jwt.sign({
      sub: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      email: 'deleted@example.com',
      planType: 'FREE',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ message: 'Unauthorized' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1' },
      select: { id: true, deletedAt: true },
    });
  });
});

describe('rate limit atrás do gateway', () => {
  // Toda requisição chega pelo nginx: o socket é sempre o IP do gateway. O
  // cliente real é o último elemento do X-Forwarded-For, que o gateway anexa.
  const GATEWAY_IP = '10.89.0.2';
  const login = (forwardedFor: string) =>
    app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: GATEWAY_IP,
      headers: { 'x-forwarded-for': forwardedFor },
      payload: { email: 'rate-limit@example.com', password: 'qualquer-senha-1' },
    });

  it('conta o limite por cliente, não pelo IP do gateway', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    for (let i = 0; i < 5; i++) {
      expect((await login('203.0.113.10')).statusCode).not.toBe(429);
    }
    expect((await login('203.0.113.10')).statusCode).toBe(429);

    // Outro cliente atrás do mesmo gateway não herda o bloqueio.
    expect((await login('203.0.113.11')).statusCode).not.toBe(429);

    // O cliente controla só o começo do X-Forwarded-For: forjar um IP ali não
    // escapa do limite, porque vale o elemento que o gateway anexou.
    expect((await login('198.51.100.7, 203.0.113.10')).statusCode).toBe(429);
  });
});
