jest.mock('./financing.service', () => ({
  financingService: {
    list: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    updateBalance: jest.fn(),
    summary: jest.fn(),
  },
}));

import { FinancingController } from './financing.controller';
import { financingService } from './financing.service';

const serviceMock = financingService as jest.Mocked<typeof financingService>;

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
}

describe('FinancingController', () => {
  const validId = '123e4567-e89b-12d3-a456-426614174000';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should create a financing with 201 status', async () => {
    serviceMock.create.mockResolvedValue({ id: 'fin-1' } as any);
    const reply = createReply();

    await FinancingController.create(
      {
        body: {
          name: 'Casa',
          type: 'real_estate',
          institution: 'Banco',
          total_amount: 100000,
          monthly_payment: 1000,
          installments_total: 120,
          start_date: '2026-01-01',
          status: 'active',
        },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(201);
    expect(reply.send).toHaveBeenCalledWith({ id: 'fin-1' });
  });

  it('should list financings', async () => {
    serviceMock.list.mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } } as any);
    const reply = createReply();

    await FinancingController.list(
      { query: { page: 1, limit: 20 }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({
      data: [],
      meta: { page: 1, limit: 20, total: 0 },
    });
  });

  it('should return financing by id', async () => {
    serviceMock.getById.mockResolvedValue({ id: 'fin-1' } as any);
    const reply = createReply();

    await FinancingController.getById(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'fin-1' });
  });

  it('should return 404 when financing is missing', async () => {
    serviceMock.getById.mockResolvedValue(null as any);
    const reply = createReply();

    await FinancingController.getById(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should update a financing', async () => {
    serviceMock.update.mockResolvedValue({ id: 'fin-1', name: 'Casa 2' } as any);
    const reply = createReply();

    await FinancingController.update(
      {
        params: { id: validId },
        body: { name: 'Casa 2' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'fin-1', name: 'Casa 2' });
  });

  it('should return 404 when update target is missing', async () => {
    serviceMock.update.mockResolvedValue({ notFound: true } as any);
    const reply = createReply();

    await FinancingController.update(
      {
        params: { id: validId },
        body: { name: 'Casa 2' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  // WEA-06: parcelas pagas acima do total ou saldo devedor acima do valor total viram 400 no update.
  it('responde 400 quando o update deixaria parcelas ou saldo incoerentes', async () => {
    const cases: Array<[unknown, string]> = [
      [{ invalidInstallments: true }, 'As parcelas pagas nao podem passar do total de parcelas.'],
      [{ invalidOutstanding: true }, 'O saldo devedor nao pode passar do valor total.'],
    ];
    for (const [result, message] of cases) {
      serviceMock.update.mockResolvedValue(result as any);
      const reply = createReply();
      await FinancingController.update(
        { params: { id: validId }, body: { installments_paid: 30 }, user: { sub: 'user-1' } } as any,
        reply as any,
      );
      expect(reply.status).toHaveBeenCalledWith(400);
      expect(reply.send).toHaveBeenCalledWith({ message });
    }
  });

  it('atualiza o saldo devedor e devolve o financiamento', async () => {
    serviceMock.updateBalance.mockResolvedValue({ id: 'fin-1', outstandingAmount: 500 } as any);
    const reply = createReply();

    await FinancingController.updateBalance(
      { params: { id: validId }, body: { outstanding_amount: 500 }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(serviceMock.updateBalance).toHaveBeenCalledWith(validId, 'user-1', { outstanding_amount: 500 });
    expect(reply.send).toHaveBeenCalledWith({ id: 'fin-1', outstandingAmount: 500 });
  });

  it('responde 404, 409 e 400 conforme o resultado do saldo devedor', async () => {
    const cases: Array<[unknown, number]> = [
      [{ notFound: true }, 404],
      [{ readOnly: true }, 409],
      [{ invalidInstallments: true }, 400],
      [{ invalidOutstanding: true }, 400],
    ];
    for (const [result, status] of cases) {
      serviceMock.updateBalance.mockResolvedValue(result as any);
      const reply = createReply();
      await FinancingController.updateBalance(
        { params: { id: validId }, body: { outstanding_amount: 500 }, user: { sub: 'user-1' } } as any,
        reply as any,
      );
      expect(reply.status).toHaveBeenCalledWith(status);
    }
  });

  it('should return 204 when deleting a financing', async () => {
    serviceMock.delete.mockResolvedValue({ ok: true } as any);
    const reply = createReply();

    await FinancingController.delete(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('should return 404 when deleting a missing financing', async () => {
    serviceMock.delete.mockResolvedValue({ notFound: true } as any);
    const reply = createReply();

    await FinancingController.delete(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should return summary data', async () => {
    serviceMock.summary.mockResolvedValue({ totalDebt: 100 } as any);
    const reply = createReply();

    await FinancingController.summary({ user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.send).toHaveBeenCalledWith({ totalDebt: 100 });
  });
});
