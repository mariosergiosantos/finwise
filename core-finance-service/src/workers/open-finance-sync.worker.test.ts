import { processPendingEvents } from '../modules/open-finance/open-finance.inbox';
import { startOpenFinanceSyncWorker, stopOpenFinanceSyncWorker } from './open-finance-sync.worker';

const mockReconcile = jest.fn();

jest.mock('../modules/open-finance/open-finance.container', () => ({
  getOpenFinance: () => ({ sync: { reconcile: mockReconcile } }),
}));
jest.mock('../modules/open-finance/open-finance.inbox', () => ({ processPendingEvents: jest.fn() }));

const HOUR_MS = 60 * 60 * 1000;

describe('open finance sync worker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReconcile.mockReset().mockResolvedValue(undefined);
    jest.mocked(processPendingEvents).mockReset().mockResolvedValue(0);
  });

  afterEach(async () => {
    stopOpenFinanceSyncWorker();
    await jest.advanceTimersByTimeAsync(5_000);
    jest.useRealTimers();
  });

  it('reconcilia ao subir e depois de hora em hora', async () => {
    void startOpenFinanceSyncWorker();
    await jest.advanceTimersByTimeAsync(0);
    expect(mockReconcile).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(HOUR_MS - 5_000);
    expect(mockReconcile).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(5_000);
    expect(mockReconcile).toHaveBeenCalledTimes(2);
  });

  it('segue rodando quando a reconciliacao falha', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockReconcile.mockRejectedValueOnce(new Error('falhou'));

    void startOpenFinanceSyncWorker();
    await jest.advanceTimersByTimeAsync(10_000);

    expect(jest.mocked(processPendingEvents).mock.calls.length).toBeGreaterThan(1);
  });
});
