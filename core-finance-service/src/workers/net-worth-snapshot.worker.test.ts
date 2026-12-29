jest.mock('../modules/net-worth/net-worth.service', () => ({
  netWorthService: { captureCurrentMonth: jest.fn() },
}));

import { netWorthService } from '../modules/net-worth/net-worth.service';
import { runNetWorthSnapshot, startNetWorthSnapshotWorker, stopNetWorthSnapshotWorker } from './net-worth-snapshot.worker';

const capture = netWorthService.captureCurrentMonth as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  capture.mockReset().mockResolvedValue({ captured: 0 });
});

afterEach(() => {
  stopNetWorthSnapshotWorker();
  jest.useRealTimers();
});

describe('net worth snapshot worker', () => {
  it('roda logo após o boot e de hora em hora, sem duplicar o agendamento', async () => {
    startNetWorthSnapshotWorker();
    startNetWorthSnapshotWorker();
    expect(capture).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(90 * 1000);
    expect(capture).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(capture).toHaveBeenCalledTimes(2);

    stopNetWorthSnapshotWorker();
    await jest.advanceTimersByTimeAsync(3 * 60 * 60 * 1000);
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it('uma falha não derruba o processo e a rodada seguinte funciona', async () => {
    capture.mockRejectedValueOnce(new Error('banco fora')).mockRejectedValueOnce('sem Error');
    await expect(runNetWorthSnapshot()).resolves.toBeUndefined();
    await expect(runNetWorthSnapshot()).resolves.toBeUndefined();
    await runNetWorthSnapshot();
    expect(capture).toHaveBeenCalledTimes(3);
  });

  it('não sobrepõe uma rodada em andamento', async () => {
    let release: () => void = () => undefined;
    capture.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ captured: 1 }); }));
    const first = runNetWorthSnapshot();
    await runNetWorthSnapshot();
    expect(capture).toHaveBeenCalledTimes(1);
    release();
    await first;
  });
});
