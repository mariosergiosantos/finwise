jest.mock('./investment-movement.service', () => ({
  investmentMovementService: {
    listMovements: jest.fn(),
    addMovement: jest.fn(),
    deleteMovement: jest.fn(),
  },
}));

import { InvestmentMovementController } from './investment-movement.controller';
import { investmentMovementService } from './investment-movement.service';

const serviceMock = investmentMovementService as jest.Mocked<typeof investmentMovementService>;

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
}

const id = '123e4567-e89b-12d3-a456-426614174000';
const movementId = '223e4567-e89b-12d3-a456-426614174000';
const accountId = '323e4567-e89b-12d3-a456-426614174000';

describe('InvestmentMovementController', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lista os movimentos da posicao', async () => {
    serviceMock.listMovements.mockResolvedValue({ data: [] });
    const reply = createReply();

    await InvestmentMovementController.list({ params: { id }, user: { sub: 'user-1' } } as any, reply as any);

    expect(serviceMock.listMovements).toHaveBeenCalledWith('user-1', id);
    expect(reply.send).toHaveBeenCalledWith({ data: [] });
  });

  it('lista devolve 404 quando a posicao nao existe', async () => {
    serviceMock.listMovements.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InvestmentMovementController.list({ params: { id }, user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('cria o movimento convertendo os campos do corpo e responde 201', async () => {
    serviceMock.addMovement.mockResolvedValue({ movement: { id: 'm1' } } as any);
    const reply = createReply();

    await InvestmentMovementController.create(
      {
        params: { id },
        body: { kind: 'contribution', amount: 100, occurred_at: '2026-11-05', note: 'x', account_id: accountId },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(serviceMock.addMovement).toHaveBeenCalledWith('user-1', id, {
      kind: 'contribution',
      amount: 100,
      occurredAt: new Date('2026-11-05'),
      note: 'x',
      accountId,
    });
    expect(reply.status).toHaveBeenCalledWith(201);
    expect(reply.send).toHaveBeenCalledWith({ movement: { id: 'm1' } });
  });

  it('cria sem data nem conta repassa undefined', async () => {
    serviceMock.addMovement.mockResolvedValue({ movement: { id: 'm1' } } as any);

    await InvestmentMovementController.create(
      { params: { id }, body: { kind: 'yield', amount: 5 }, user: { sub: 'user-1' } } as any,
      createReply() as any,
    );

    expect(serviceMock.addMovement).toHaveBeenCalledWith('user-1', id, {
      kind: 'yield',
      amount: 5,
      occurredAt: undefined,
      note: undefined,
      accountId: undefined,
    });
  });

  it.each([
    [{ notFound: true }, 404],
    [{ readOnly: true }, 409],
    [{ notActive: true }, 409],
    [{ insufficient: true }, 400],
    [{ invalidAccount: true }, 400],
    [{ connectedAccount: true }, 400],
  ])('cria traduz %j em %i', async (result, status) => {
    serviceMock.addMovement.mockResolvedValue(result as any);
    const reply = createReply();

    await InvestmentMovementController.create(
      { params: { id }, body: { kind: 'yield', amount: 5 }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(status);
  });

  it('exclui o movimento e responde 204', async () => {
    serviceMock.deleteMovement.mockResolvedValue({ ok: true });
    const reply = createReply();

    await InvestmentMovementController.delete({ params: { id, movementId }, user: { sub: 'user-1' } } as any, reply as any);

    expect(serviceMock.deleteMovement).toHaveBeenCalledWith('user-1', movementId, id);
    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it.each([
    [{ notFound: true }, 404],
    [{ conflict: true }, 409],
  ])('exclui traduz %j em %i', async (result, status) => {
    serviceMock.deleteMovement.mockResolvedValue(result as any);
    const reply = createReply();

    await InvestmentMovementController.delete({ params: { id, movementId }, user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(status);
  });
});
