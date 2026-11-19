jest.mock('./investment.service', () => ({
  investmentService: {
    list: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    summary: jest.fn(),
  },
}));

import { InvestmentController } from './investment.controller';
import { investmentService } from './investment.service';

const serviceMock = investmentService as jest.Mocked<typeof investmentService>;

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
}

describe('InvestmentController', () => {
  const validId = '123e4567-e89b-12d3-a456-426614174000';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 404 when investment is missing', async () => {
    serviceMock.getById.mockResolvedValue(null);
    const reply = createReply();

    await InvestmentController.getById(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Investment not found' });
  });

  it('should create an investment with 201 status', async () => {
    serviceMock.create.mockResolvedValue({ id: 'inv-1' } as any);
    const reply = createReply();

    await InvestmentController.create(
      {
        body: {
          name: 'Tesouro',
          type: 'fixed_income',
          institution: 'XP',
          amount: 1000,
          status: 'active',
        },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(201);
    expect(reply.send).toHaveBeenCalledWith({ id: 'inv-1' });
  });

  it('should return an investment by id', async () => {
    serviceMock.getById.mockResolvedValue({ id: 'inv-1' } as any);
    const reply = createReply();

    await InvestmentController.getById(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'inv-1' });
  });

  it('should list investments', async () => {
    serviceMock.list.mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } } as any);
    const reply = createReply();

    await InvestmentController.list(
      { query: { page: 1, limit: 20 }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({
      data: [],
      meta: { page: 1, limit: 20, total: 0 },
    });
  });

  it('should update an investment', async () => {
    serviceMock.update.mockResolvedValue({ id: 'inv-1', name: 'Atualizado' } as any);
    const reply = createReply();

    await InvestmentController.update(
      {
        params: { id: validId },
        body: { name: 'Atualizado' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'inv-1', name: 'Atualizado' });
  });

  it('should return 404 when update target is missing', async () => {
    serviceMock.update.mockResolvedValue({ notFound: true } as any);
    const reply = createReply();

    await InvestmentController.update(
      {
        params: { id: validId },
        body: { name: 'Atualizado' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should return investment summary', async () => {
    serviceMock.summary.mockResolvedValue({ totalInvested: 100 } as any);
    const reply = createReply();

    await InvestmentController.summary({ user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.send).toHaveBeenCalledWith({ totalInvested: 100 });
  });

  it('repassa os filtros da query ao resumo, separados do escopo', async () => {
    serviceMock.summary.mockResolvedValue({ totalInvested: 10 } as any);
    const reply = createReply();

    await InvestmentController.summary(
      { user: { sub: 'user-1' }, query: { search: ' cdb ', institution: 'XP', type: 'funds' } } as any,
      reply as any,
    );

    expect(serviceMock.summary).toHaveBeenLastCalledWith(expect.anything(), {
      search: 'cdb',
      institution: 'XP',
      type: 'funds',
    });
  });

  it('should return 204 on delete success', async () => {
    serviceMock.delete.mockResolvedValue({ ok: true });
    const reply = createReply();

    await InvestmentController.delete(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('should return 404 when delete target is missing', async () => {
    serviceMock.delete.mockResolvedValue({ notFound: true } as any);
    const reply = createReply();

    await InvestmentController.delete(
      { params: { id: validId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });
});
