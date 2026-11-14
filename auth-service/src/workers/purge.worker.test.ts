jest.mock('../modules/privacy/purge.service', () => ({ purgeService: { runDue: jest.fn(), purgeExpiredExports: jest.fn() } }));

import { purgeService } from '../modules/privacy/purge.service';
import { runPurge, startPurgeWorker, stopPurgeWorker } from './purge.worker';

const runDue = purgeService.runDue as jest.Mock;
const purgeExpiredExports = purgeService.purgeExpiredExports as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  runDue.mockReset().mockResolvedValue({ due: 0, purged: 0, failed: 0 });
  purgeExpiredExports.mockReset().mockResolvedValue(0);
});

afterEach(() => {
  stopPurgeWorker();
  jest.useRealTimers();
});

describe('purge worker', () => {
  it('roda dois minutos depois do boot e depois de hora em hora', async () => {
    startPurgeWorker();
    expect(runDue).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(2 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);
  });

  it('start duas vezes não duplica; stop cancela', async () => {
    startPurgeWorker();
    startPurgeWorker();
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);

    stopPurgeWorker();
    await jest.advanceTimersByTimeAsync(3 * 60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);
  });

  it('uma falha na rodada não derruba o processo', async () => {
    runDue.mockRejectedValueOnce(new Error('banco fora'));
    await expect(runPurge()).resolves.toBeUndefined();

    runDue.mockRejectedValueOnce('sem Error');
    await expect(runPurge()).resolves.toBeUndefined();
  });

  it('registra quando havia contas vencidas', async () => {
    runDue.mockResolvedValueOnce({ due: 3, purged: 2, failed: 1 });
    await expect(runPurge()).resolves.toBeUndefined();
    expect(runDue).toHaveBeenCalledTimes(1);
  });

  it('não sobrepõe uma rodada em andamento', async () => {
    let release: () => void = () => undefined;
    runDue.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ due: 0, purged: 0, failed: 0 }); }));

    const first = runPurge();
    await runPurge();
    expect(runDue).toHaveBeenCalledTimes(1);

    release();
    await first;
  });

  it('a cada rodada também remove os arquivos de exportação vencidos', async () => {
    purgeExpiredExports.mockResolvedValueOnce(4);

    await runPurge();

    expect(purgeExpiredExports).toHaveBeenCalledTimes(1);
  });

  it('uma falha na limpeza de exportações não derruba o processo', async () => {
    purgeExpiredExports.mockRejectedValueOnce(new Error('disco cheio'));

    await expect(runPurge()).resolves.toBeUndefined();
  });
});
