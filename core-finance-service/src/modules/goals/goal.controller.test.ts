jest.mock('./goal.service', () => ({
  goalService: { update: jest.fn(), create: jest.fn() },
}));

import { GoalController } from './goal.controller';
import { goalService } from './goal.service';

const update = goalService.update as jest.Mock;
const create = goalService.create as jest.Mock;
const ID = '123e4567-e89b-12d3-a456-426614174000';

function createReply() {
  return { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() };
}

const request = (body: unknown) => ({ params: { id: ID }, body, user: { sub: 'user-1' } }) as any;

describe('GoalController.update', () => {
  beforeEach(() => jest.clearAllMocks());

  // PLAN-05: data alvo antes do inicio (considerando o que esta gravado) vira 400.
  it('responde 400 quando a data alvo fica antes do inicio', async () => {
    update.mockResolvedValue({ invalidDates: true });
    const reply = createReply();

    await GoalController.update(request({ targetDate: '2026-05-31' }), reply as any);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith({ message: 'A data alvo não pode ser anterior à data de início.' });
  });

  it('responde 404 para meta inexistente e devolve a meta atualizada no sucesso', async () => {
    update.mockResolvedValueOnce({ notFound: true });
    const notFound = createReply();
    await GoalController.update(request({ name: 'x' }), notFound as any);
    expect(notFound.status).toHaveBeenCalledWith(404);

    update.mockResolvedValueOnce({ id: ID, name: 'x' });
    const ok = createReply();
    await GoalController.update(request({ name: 'x' }), ok as any);
    expect(ok.send).toHaveBeenCalledWith({ id: ID, name: 'x' });
    expect(update).toHaveBeenLastCalledWith('user-1', ID, { name: 'x' });
  });
});

describe('GoalController.create', () => {
  beforeEach(() => jest.clearAllMocks());

  it('responde 400 quando a data alvo fica antes do inicio efetivo (hoje)', async () => {
    create.mockResolvedValue({ invalidDates: true });
    const reply = createReply();

    await GoalController.create({ body: { name: 'x', targetAmount: 10, targetDate: '2020-01-01' }, user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send).toHaveBeenCalledWith({ message: 'A data alvo não pode ser anterior à data de início.' });
  });
});
