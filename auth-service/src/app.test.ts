jest.mock('./lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
  },
}));

// Achado 13 (pentest 2026-09-26): a trava de login por conta (login-lockout.ts) tem
// sua propria suite (src/lib/login-lockout.test.ts) com Redis mockado. Mockamos aqui
// tambem para nao depender de um Redis real neste teste unitario de app inteiro, e
// para nao misturar a trava por conta (chave por e-mail) com o teste abaixo, que
// verifica isoladamente a chave por IP do rate limit do fastify/rate-limit.
jest.mock('./lib/login-lockout', () => ({
  isLoginLocked: jest.fn().mockResolvedValue(null),
  registerLoginFailure: jest.fn().mockResolvedValue(undefined),
  clearLoginFailures: jest.fn().mockResolvedValue(undefined),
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

describe('access token lifetime (achado 7, pentest 2026-09-26 — Fase 4B minor)', () => {
  // Regressão: ACCESS_TOKEN_TTL_SECONDS (token-revocation.ts) é a fonte única
  // tanto do `expiresIn` assinado aqui quanto do TTL da marca `revoked_user:{id}`
  // no Redis. Se um dos dois divergir do outro (ex.: alguém muda um sem o outro),
  // a marca de revogação expira antes do token, e um token pós-soft-delete
  // volta a ser aceito depois desse desalinhamento — daí o valor exato importa.
  it('signs access tokens with a 900s (15min) lifetime', () => {
    const token = app.jwt.sign({
      sub: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      email: 'lifetime@example.com',
      planType: 'FREE',
    });

    const decoded = app.jwt.decode<{ iat: number; exp: number }>(token);

    expect(decoded).not.toBeNull();
    expect(decoded!.exp - decoded!.iat).toBe(900);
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
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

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
