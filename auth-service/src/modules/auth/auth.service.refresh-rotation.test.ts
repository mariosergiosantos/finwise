/**
 * AUTH-05 (revisao de seguranca): rotacao do refresh com banco e Redis em
 * memoria. Dentro da janela, quem reapresenta o mesmo cookie recebe EXATAMENTE
 * o mesmo sucessor (nenhum token a mais); fora dela, ou sem a chave no Redis,
 * e reuso e a familia inteira cai, inclusive o sucessor.
 */
import crypto from 'crypto';

type Row = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revoked: boolean;
  replacedById: string | null;
};

const rows: Row[] = [];
const grace = new Map<string, string>();
let redisDown = false;
let users: Record<string, { id: string; email: string; deletedAt: Date | null }> = {};
const tick = () => new Promise((resolve) => setImmediate(resolve));

function matches(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => (row as unknown as Record<string, unknown>)[k] === v);
}

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        await tick();
        return users[where.id] ?? null;
      }),
    },
    refreshToken: {
      findUnique: jest.fn(async ({ where }: { where: Partial<Row> }) => {
        await tick();
        const row = rows.find((r) => matches(r, where));
        return row ? { ...row } : null;
      }),
      create: jest.fn(async ({ data }: { data: Omit<Row, 'id' | 'revoked' | 'replacedById'> }) => {
        await tick();
        const row: Row = { id: crypto.randomUUID(), revoked: false, replacedById: null, ...data };
        rows.push(row);
        return { ...row };
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
        await tick();
        const hit = rows.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
      deleteMany: jest.fn(async ({ where }: { where: Partial<Row> }) => {
        await tick();
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i -= 1) if (matches(rows[i], where)) rows.splice(i, 1);
        return { count: before - rows.length };
      }),
    },
  },
}));

jest.mock('../../lib/refresh-grace', () => ({
  REFRESH_GRACE_SECONDS: 3,
  reserveRefreshGrace: jest.fn(async (key: string, token: string) => {
    await tick();
    if (redisDown) return 'unavailable';
    if (grace.has(key)) return 'taken';
    grace.set(key, token);
    return 'reserved';
  }),
  readRefreshGrace: jest.fn(async (key: string) => {
    await tick();
    return redisDown ? null : grace.get(key) ?? null;
  }),
  releaseRefreshGrace: jest.fn(async (key: string) => {
    grace.delete(key);
  }),
}));

jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn() },
}));
jest.mock('../../lib/notify-user', () => ({ notifyUser: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));

import { AuthService } from './auth.service';

const service = new AuthService();
const hash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const liveTokens = (userId = 'u1') => rows.filter((r) => r.userId === userId && !r.revoked).length;

function seed(token: string, over: Partial<Row> = {}): Row {
  const row: Row = {
    id: crypto.randomUUID(),
    userId: 'u1',
    tokenHash: hash(token),
    expiresAt: new Date(Date.now() + 3_600_000),
    revoked: false,
    replacedById: null,
    ...over,
  };
  rows.push(row);
  return row;
}

beforeEach(() => {
  rows.length = 0;
  grace.clear();
  redisDown = false;
  users = { u1: { id: 'u1', email: 'u1@test.com', deletedAt: null } };
});

const newToken = (r: Awaited<ReturnType<AuthService['refreshTokens']>>) =>
  'newRefreshToken' in r ? r.newRefreshToken : null;

describe('refreshTokens: rotacao com janela no Redis', () => {
  it('3 refresh simultaneos com o mesmo cookie recebem o mesmo sucessor e so 1 token fica vivo', async () => {
    seed('cookie');

    const results = await Promise.all([1, 2, 3].map(() => service.refreshTokens('cookie')));

    const tokens = results.map(newToken);
    expect(tokens[0]).toEqual(expect.any(String));
    expect(new Set(tokens).size).toBe(1);
    expect(liveTokens()).toBe(1);
  });

  it('3 refresh em sequencia dentro da janela tambem devolvem o mesmo sucessor', async () => {
    seed('cookie');

    const first = newToken(await service.refreshTokens('cookie'));
    const second = newToken(await service.refreshTokens('cookie'));
    const third = newToken(await service.refreshTokens('cookie'));

    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(liveTokens()).toBe(1);
  });

  it('replay depois da janela revoga tudo, inclusive o sucessor entregue na janela', async () => {
    seed('cookie');
    const successor = newToken(await service.refreshTokens('cookie'));
    expect(newToken(await service.refreshTokens('cookie'))).toBe(successor);

    grace.clear(); // a chave expirou (TTL de 3 s)

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(0);
    await expect(service.refreshTokens(successor as string)).resolves.toEqual({ invalidToken: true });
  });

  it('o sucessor segue na cadeia: rotaciona normalmente e o replay dele tambem e detectado', async () => {
    seed('cookie');
    const s1 = newToken(await service.refreshTokens('cookie')) as string;
    const s2 = newToken(await service.refreshTokens(s1)) as string;
    expect(s2).not.toBe(s1);

    grace.clear();
    await expect(service.refreshTokens(s1)).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(0);
  });

  it('sem Redis (fail-closed) a segunda apresentacao e reuso e derruba a familia', async () => {
    redisDown = true;
    seed('cookie');

    const successor = newToken(await service.refreshTokens('cookie'));
    expect(successor).toEqual(expect.any(String));

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(0);
  });

  it('chave no Redis que nao bate com o sucessor gravado e reuso', async () => {
    const succ = seed('succ');
    seed('cookie', { revoked: true, replacedById: succ.id });
    grace.set(hash('cookie'), 'outro-token');

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(0);
  });

  it('sucessor ja revogado (logout) dentro da janela e reuso', async () => {
    seed('cookie');
    const successor = newToken(await service.refreshTokens('cookie')) as string;
    await service.revokeRefreshToken(successor);

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
  });

  it('token revogado sem rotacao (logout, troca de senha) so recebe 401, sem derrubar as outras sessoes', async () => {
    seed('cookie', { revoked: true });
    seed('outro-dispositivo');

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(1);
  });

  it('quem segura a reserva e perde o claim (revogado no meio) libera a chave e nao deixa token solto', async () => {
    const row = seed('cookie');
    const { prisma } = jest.requireMock('../../lib/prisma');
    (prisma.refreshToken.updateMany as jest.Mock).mockImplementationOnce(async () => {
      row.revoked = true; // logout entre a leitura e o claim
      return { count: 0 };
    });

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(grace.has(hash('cookie'))).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it('desiste de esperar quando a rotacao em andamento nao termina', async () => {
    seed('cookie');
    grace.set(hash('cookie'), 'succ-em-andamento'); // reservado, mas o claim nunca acontece

    await expect(service.refreshTokens('cookie')).resolves.toEqual({ invalidToken: true });
    expect(liveTokens()).toBe(1);
  });

  it('conta excluida: userNotFound na rotacao e na janela', async () => {
    seed('cookie');
    const successor = newToken(await service.refreshTokens('cookie'));
    expect(successor).toEqual(expect.any(String));

    users = {};
    await expect(service.refreshTokens('cookie')).resolves.toEqual({ userNotFound: true });

    seed('outro');
    await expect(service.refreshTokens('outro')).resolves.toEqual({ userNotFound: true });
  });

  it('token inexistente ou expirado: invalidToken', async () => {
    seed('velho', { expiresAt: new Date(Date.now() - 1000) });
    await expect(service.refreshTokens('nao-existe')).resolves.toEqual({ invalidToken: true });
    await expect(service.refreshTokens('velho')).resolves.toEqual({ invalidToken: true });
  });
});
