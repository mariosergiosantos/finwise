jest.mock('../modules/recurring/recurring.service', () => ({
  recurringService: { runDue: jest.fn() },
}));

import { recurringService } from '../modules/recurring/recurring.service';
import { runRecurringTransactions, startRecurringWorker, stopRecurringWorker } from './recurring.worker';

const runDue = recurringService.runDue as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  runDue.mockReset().mockResolvedValue({ rules: 0, generated: 0 });
});

afterEach(() => {
  stopRecurringWorker();
  jest.useRealTimers();
});

describe('recurring worker', () => {
  it('roda um minuto depois do boot e depois de hora em hora', async () => {
    startRecurringWorker();
    expect(runDue).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);
  });

  it('start duas vezes não duplica o agendamento; stop cancela', async () => {
    startRecurringWorker();
    startRecurringWorker();
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);

    stopRecurringWorker();
    await jest.advanceTimersByTimeAsync(3 * 60 * 60 * 1000);
    expect(runDue).toHaveBeenCalledTimes(2);
  });

  it('uma falha na rodada não derruba o processo', async () => {
    runDue.mockRejectedValueOnce(new Error('banco fora'));
    await expect(runRecurringTransactions()).resolves.toBeUndefined();

    runDue.mockRejectedValueOnce('erro sem Error');
    await expect(runRecurringTransactions()).resolves.toBeUndefined();
  });

  it('registra quando gerou lançamentos', async () => {
    runDue.mockResolvedValueOnce({ rules: 2, generated: 3 });
    await expect(runRecurringTransactions()).resolves.toBeUndefined();
    expect(runDue).toHaveBeenCalledTimes(1);
  });

  it('não sobrepõe uma rodada que ainda não terminou', async () => {
    let release: () => void = () => undefined;
    runDue.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ rules: 0, generated: 0 }); }));

    const first = runRecurringTransactions();
    await runRecurringTransactions();
    expect(runDue).toHaveBeenCalledTimes(1);

    release();
    await first;
  });
});
