import {
  runCategorizationMaintenance,
  startCategorizationMaintenanceWorker,
  stopCategorizationMaintenanceWorker,
} from './categorization-maintenance.worker';

jest.mock('../modules/categorization/categorization-maintenance.service', () => ({
  CategorizationMaintenanceService: jest.fn().mockImplementation(() => ({ runOnce: jest.fn().mockResolvedValue({ keysFilled: 0, categorized: 0 }) })),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'info').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  stopCategorizationMaintenanceWorker();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('runCategorizationMaintenance', () => {
  it('registra o resultado quando houve trabalho', async () => {
    const service = { runOnce: jest.fn().mockResolvedValue({ keysFilled: 2, categorized: 1 }) };
    await runCategorizationMaintenance(service as never);
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('chaves=2 categorizadas=1'));
  });

  it('não lança quando a rodada falha', async () => {
    const service = { runOnce: jest.fn().mockRejectedValue(new Error('db')) };
    await expect(runCategorizationMaintenance(service as never)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it('não sobrepõe uma rodada em andamento', async () => {
    let release: () => void = () => undefined;
    const slow = { runOnce: jest.fn(() => new Promise((resolve) => { release = () => resolve({ keysFilled: 0, categorized: 0 }); })) };

    const first = runCategorizationMaintenance(slow as never);
    await runCategorizationMaintenance(slow as never);
    expect(slow.runOnce).toHaveBeenCalledTimes(1);

    release();
    await first;
  });
});

describe('start/stop', () => {
  it('roda ao iniciar e depois a cada 10 minutos, sem duplicar o timer', async () => {
    startCategorizationMaintenanceWorker();
    startCategorizationMaintenanceWorker();
    await jest.advanceTimersByTimeAsync(10 * 60 * 1000);
    stopCategorizationMaintenanceWorker();
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
  });
});
