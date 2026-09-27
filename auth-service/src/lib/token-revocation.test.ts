jest.mock('./redis', () => ({
  redis: { set: jest.fn() },
}));

import { redis } from './redis';
import { revokeUser, revokedUserKey, ACCESS_TOKEN_TTL_SECONDS } from './token-revocation';

describe('revokeUser', () => {
  it('grava a marca de revogacao no Redis com TTL igual ao access token', async () => {
    (redis.set as jest.Mock).mockResolvedValue('OK');
    await revokeUser('user-1');
    expect(redis.set).toHaveBeenCalledWith(
      revokedUserKey('user-1'),
      '1',
      'EX',
      ACCESS_TOKEN_TTL_SECONDS,
    );
  });

  it('nao lanca quando o Redis esta indisponivel (nao deve impedir o soft-delete)', async () => {
    (redis.set as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(revokeUser('user-1')).resolves.toBeUndefined();
  });
});
