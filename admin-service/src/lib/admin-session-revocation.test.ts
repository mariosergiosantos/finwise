jest.mock('./redis', () => ({
  redis: { sadd: jest.fn(), expire: jest.fn(), srem: jest.fn(), smembers: jest.fn(), del: jest.fn(), set: jest.fn(), get: jest.fn() },
}));

import { redis } from './redis';
import {
  ADMIN_ACCESS_TOKEN_TTL_SECONDS,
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
    expect(r.set).toHaveBeenCalledWith(adminRevokedBeforeKey('a1'), '1700000000', 'EX', ADMIN_ACCESS_TOKEN_TTL_SECONDS);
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
