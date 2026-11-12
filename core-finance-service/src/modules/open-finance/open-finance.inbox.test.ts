jest.mock('../../lib/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    openFinanceWebhookEvent: { update: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { processPendingEvents } from './open-finance.inbox';

const queryRaw = prisma.$queryRaw as unknown as jest.Mock;
const update = prisma.openFinanceWebhookEvent.update as jest.Mock;
const NOW = new Date('2026-11-06T12:00:00.000Z');
const event = { id: 'evt-1', event: 'item/updated', itemId: 'item-1', payload: {}, attempts: 1 };

describe('processPendingEvents', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('devolve zero sem eventos', async () => {
    queryRaw.mockResolvedValue([]);

    await expect(processPendingEvents({ handleEvent: jest.fn() }, () => NOW)).resolves.toBe(0);
  });

  it('marca como processado apos sucesso', async () => {
    queryRaw.mockResolvedValue([event]);
    const handleEvent = jest.fn().mockResolvedValue(undefined);

    await expect(processPendingEvents({ handleEvent }, () => NOW)).resolves.toBe(1);

    expect(handleEvent).toHaveBeenCalledWith({ event: 'item/updated', itemId: 'item-1', payload: {} });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'evt-1' },
      data: { status: 'processed', processedAt: NOW },
    });
  });

  it('reagenda com espera crescente quando falha', async () => {
    queryRaw.mockResolvedValue([{ ...event, attempts: 3 }]);

    await processPendingEvents({ handleEvent: jest.fn().mockRejectedValue(new Error('pluggy fora')) }, () => NOW);

    expect(update).toHaveBeenCalledWith({
      where: { id: 'evt-1' },
      data: { status: 'pending', nextAttemptAt: new Date(NOW.getTime() + 8 * 60 * 1000) },
    });
  });

  it('limita a espera entre tentativas a 6 horas', async () => {
    queryRaw.mockResolvedValue([{ ...event, attempts: 9 }]);

    await processPendingEvents({ handleEvent: jest.fn().mockRejectedValue(new Error('x')) }, () => NOW);

    expect(update.mock.calls[0][0].data.nextAttemptAt).toEqual(new Date(NOW.getTime() + 6 * 60 * 60 * 1000));
  });

  it('desiste apos o numero maximo de tentativas, sem perder o registro', async () => {
    queryRaw.mockResolvedValue([{ ...event, attempts: 10 }]);

    await processPendingEvents({ handleEvent: jest.fn().mockRejectedValue(new Error('x')) }, () => NOW);

    expect(update).toHaveBeenCalledWith({ where: { id: 'evt-1' }, data: { status: 'failed' } });
  });

  it('uma falha nao impede os demais eventos do lote', async () => {
    queryRaw.mockResolvedValue([event, { ...event, id: 'evt-2' }]);
    const handleEvent = jest.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);

    await expect(processPendingEvents({ handleEvent }, () => NOW)).resolves.toBe(2);

    expect(handleEvent).toHaveBeenCalledTimes(2);
  });
});
