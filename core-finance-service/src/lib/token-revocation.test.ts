jest.mock('./redis', () => ({
  redis: { get: jest.fn() },
}));

import { redis } from './redis';
import { isUserRevoked, revokedUserKey } from './token-revocation';

describe('isUserRevoked', () => {
  it('retorna false quando nao ha marca de revogacao no Redis', async () => {
    (redis.get as jest.Mock).mockResolvedValue(null);
    await expect(isUserRevoked('user-1')).resolves.toBe(false);
    expect(redis.get).toHaveBeenCalledWith(revokedUserKey('user-1'));
  });

  it('retorna true quando ha marca de revogacao no Redis', async () => {
    (redis.get as jest.Mock).mockResolvedValue('1');
    await expect(isUserRevoked('user-1')).resolves.toBe(true);
  });

  it('falha aberta (retorna false) quando o Redis esta indisponivel', async () => {
    (redis.get as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(isUserRevoked('user-1')).resolves.toBe(false);
  });
});
