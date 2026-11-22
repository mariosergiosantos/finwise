jest.mock('./redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
}));

import { redis } from './redis';
import {
  REFRESH_GRACE_SECONDS,
  readRefreshGrace,
  refreshGraceKey,
  releaseRefreshGrace,
  reserveRefreshGrace,
} from './refresh-grace';

const r = redis as unknown as Record<string, jest.Mock>;

beforeEach(() => jest.resetAllMocks());

describe('refresh-grace', () => {
  it('janela de 3 s', () => {
    expect(REFRESH_GRACE_SECONDS).toBe(3);
    expect(refreshGraceKey('abc')).toBe('rt_grace:abc');
  });

  it('reserva com NX e o TTL da janela', async () => {
    r.set.mockResolvedValue('OK');
    await expect(reserveRefreshGrace('h1', 'succ')).resolves.toBe('reserved');
    expect(r.set).toHaveBeenCalledWith('rt_grace:h1', 'succ', 'EX', 3, 'NX');
  });

  it('devolve taken quando outra requisicao ja reservou', async () => {
    r.set.mockResolvedValue(null);
    await expect(reserveRefreshGrace('h1', 'succ')).resolves.toBe('taken');
  });

  it('devolve unavailable quando o Redis falha', async () => {
    r.set.mockRejectedValue(new Error('down'));
    await expect(reserveRefreshGrace('h1', 'succ')).resolves.toBe('unavailable');
  });

  it('le o sucessor e trata falha do Redis como ausencia (fail-closed)', async () => {
    r.get.mockResolvedValueOnce('succ').mockRejectedValueOnce(new Error('down'));
    await expect(readRefreshGrace('h1')).resolves.toBe('succ');
    await expect(readRefreshGrace('h1')).resolves.toBeNull();
    expect(r.get).toHaveBeenCalledWith('rt_grace:h1');
  });

  it('libera a reserva sem lancar', async () => {
    r.del.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error('down'));
    await expect(releaseRefreshGrace('h1')).resolves.toBeUndefined();
    await expect(releaseRefreshGrace('h1')).resolves.toBeUndefined();
    expect(r.del).toHaveBeenCalledWith('rt_grace:h1');
  });
});
