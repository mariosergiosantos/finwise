jest.mock('./redis', () => ({
  redis: { sadd: jest.fn(), expire: jest.fn(), srem: jest.fn(), smembers: jest.fn(), del: jest.fn(), set: jest.fn(), get: jest.fn() },
}));

jest.mock('../config/env', () => ({ env: { NODE_ENV: 'test', ADMIN_REFRESH_TOKEN_TTL_DAYS: 30 } }));

import { redis } from './redis';
import {
  adminRefreshIndexKey,
  adminRevokedBeforeKey,
  isAdminTokenRevoked,
  revokeAllAdminSessions,
  trackAdminRefreshToken,
  untrackAdminRefreshToken,
} from './admin-session-revocation';

const r = redis as unknown as Record<string, jest.Mock>;

beforeEach(() => jest.resetAllMocks());

describe('track/untrack', () => {
  it('indexa o jti no set do admin com o TTL do refresh', async () => {
    await trackAdminRefreshToken('a1', 'jti-1', 3600);
    expect(r.sadd).toHaveBeenCalledWith('admin:refresh:byAdmin:a1', 'jti-1');
    expect(r.expire).toHaveBeenCalledWith('admin:refresh:byAdmin:a1', 3600);
  });

  it('remove o jti do set', async () => {
    await untrackAdminRefreshToken('a1', 'jti-1');
    expect(r.srem).toHaveBeenCalledWith(adminRefreshIndexKey('a1'), 'jti-1');
  });

  it('nunca lanca quando o Redis falha', async () => {
    r.sadd.mockRejectedValue(new Error('down'));
    r.srem.mockRejectedValue(new Error('down'));
    await expect(trackAdminRefreshToken('a1', 'j', 10)).resolves.toBeUndefined();
    await expect(untrackAdminRefreshToken('a1', 'j')).resolves.toBeUndefined();
  });
});

describe('revokeAllAdminSessions', () => {
  it('apaga todos os refresh tokens do admin e marca o instante da revogacao', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_500);
    r.smembers.mockResolvedValue(['j1', 'j2']);

    await revokeAllAdminSessions('a1');

    expect(r.del).toHaveBeenCalledWith('admin:refresh:j1', 'admin:refresh:j2', 'admin:refresh:byAdmin:a1');
    // ADM-02: a marca dura o TTL do refresh (30 dias), nao so o do access (8h).
    expect(r.set).toHaveBeenCalledWith(adminRevokedBeforeKey('a1'), '1700000000', 'EX', 30 * 24 * 60 * 60);
    jest.restoreAllMocks();
  });

  it('com estado real no Redis: token SUPERADMIN emitido antes da revogacao deixa de valer', async () => {
    const store = new Map<string, string>();
    r.smembers.mockResolvedValue([]);
    r.del.mockResolvedValue(1);
    r.set.mockImplementation(async (key: string, value: string) => { store.set(key, value); return 'OK'; });
    r.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    const nowSeconds = 1_700_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(nowSeconds * 1000);

    const iatAntesDoRebaixamento = nowSeconds - 60;
    await expect(isAdminTokenRevoked('a1', iatAntesDoRebaixamento)).resolves.toBe(false);
    await revokeAllAdminSessions('a1');
    await expect(isAdminTokenRevoked('a1', iatAntesDoRebaixamento)).resolves.toBe(true);
    await expect(isAdminTokenRevoked('a1', nowSeconds + 1)).resolves.toBe(false);
    jest.restoreAllMocks();
  });
});

describe('isAdminTokenRevoked', () => {
  it('nao revoga sem iat', async () => {
    await expect(isAdminTokenRevoked('a1', undefined)).resolves.toBe(false);
    expect(r.get).not.toHaveBeenCalled();
  });

  it('nao revoga quando nao ha marca', async () => {
    r.get.mockResolvedValue(null);
    await expect(isAdminTokenRevoked('a1', 100)).resolves.toBe(false);
  });

  it('revoga token emitido antes da marca e aceita os emitidos depois', async () => {
    r.get.mockResolvedValue('200');
    await expect(isAdminTokenRevoked('a1', 199)).resolves.toBe(true);
    await expect(isAdminTokenRevoked('a1', 200)).resolves.toBe(false);
  });

  it('e fail-open quando o Redis falha', async () => {
    r.get.mockRejectedValue(new Error('down'));
    await expect(isAdminTokenRevoked('a1', 1)).resolves.toBe(false);
  });
});
