jest.mock('../modules/billing/trial-reminder.service', () => ({
  sendTrialEndingReminders: jest.fn(),
  sendTrialEndedNotices: jest.fn(),
}));

import { sendTrialEndedNotices, sendTrialEndingReminders } from '../modules/billing/trial-reminder.service';
import { runTrialReminders, startTrialReminders, stopTrialReminders } from './trial-reminder.scheduler';

const send = sendTrialEndingReminders as jest.Mock;
const sendEnded = sendTrialEndedNotices as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  send.mockReset().mockResolvedValue(0);
  sendEnded.mockReset().mockResolvedValue(0);
});

afterEach(() => {
  stopTrialReminders();
  jest.useRealTimers();
});

describe('trial reminder scheduler', () => {
  it('a falha do lembrete não impede o aviso de teste terminado (e vice-versa)', async () => {
    send.mockRejectedValue(new Error('smtp fora'));
    await expect(runTrialReminders()).resolves.toBeUndefined();
    expect(sendEnded).toHaveBeenCalledTimes(1);

    sendEnded.mockRejectedValue(new Error('banco fora'));
    send.mockClear();
    await expect(runTrialReminders()).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('roda pouco depois do boot e depois de hora em hora', async () => {
    startTrialReminders();
    expect(send).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(2 * 60 * 1000);
    expect(send).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('chamar start duas vezes não duplica o agendamento', async () => {
    startTrialReminders();
    startTrialReminders();

    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('stop cancela as rodadas futuras', async () => {
    startTrialReminders();
    stopTrialReminders();

    await jest.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
    expect(send).not.toHaveBeenCalled();
  });

  it('uma falha na rodada não derruba o serviço', async () => {
    send.mockRejectedValueOnce(new Error('banco fora'));
    await expect(runTrialReminders()).resolves.toBeUndefined();

    send.mockRejectedValueOnce('erro sem Error');
    await expect(runTrialReminders()).resolves.toBeUndefined();
  });
});
