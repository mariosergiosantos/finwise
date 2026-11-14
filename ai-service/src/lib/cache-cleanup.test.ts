jest.mock('./transaction-cache.service', () => ({
  transactionCacheService: { cleanup: jest.fn() },
}));

import { runCacheCleanup, startCacheCleanup, stopCacheCleanup } from './cache-cleanup';
import { transactionCacheService } from './transaction-cache.service';

const cleanup = transactionCacheService.cleanup as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  stopCacheCleanup();
  jest.useRealTimers();
});

it('remove entradas com mais de 180 dias e devolve a contagem', async () => {
  cleanup.mockResolvedValue(5);
  await expect(runCacheCleanup()).resolves.toBe(5);
  expect(cleanup).toHaveBeenCalledWith(180);
});

it('não propaga erro do banco', async () => {
  cleanup.mockRejectedValue(new Error('db down'));
  await expect(runCacheCleanup()).resolves.toBe(0);
});

it('agenda uma execução por dia e não duplica o timer', async () => {
  cleanup.mockResolvedValue(0);
  startCacheCleanup();
  startCacheCleanup();

  await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
  // Uma do boot (5 min) e uma do primeiro intervalo (24h).
  expect(cleanup).toHaveBeenCalledTimes(2);
});

it('roda também logo após o boot, sem esperar 24h', async () => {
  cleanup.mockResolvedValue(0);
  startCacheCleanup();

  await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
  expect(cleanup).toHaveBeenCalledTimes(1);
});

it('stop cancela o agendamento', async () => {
  startCacheCleanup();
  stopCacheCleanup();
  await jest.advanceTimersByTimeAsync(48 * 60 * 60 * 1000);
  expect(cleanup).not.toHaveBeenCalled();
});
