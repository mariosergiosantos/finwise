jest.mock('../../lib/prisma', () => ({
  prisma: { openFinanceWebhookEvent: { create: jest.fn() } },
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { OpenFinanceWebhookService } from './open-finance.webhook.service';

const SECRET = 'segredo-atual-com-mais-de-32-caracteres';
const PREVIOUS = 'segredo-antigo-com-mais-de-32-caracteres';
const create = prisma.openFinanceWebhookEvent.create as jest.Mock;

const service = new OpenFinanceWebhookService({ clientId: 'client-1', secrets: [SECRET, PREVIOUS] });

const body = {
  event: 'transactions/updated',
  eventId: 'evt-1',
  clientId: 'client-1',
  itemId: 'item-1',
  accountId: 'acc-1',
  transactionIds: ['tx-1'],
};

describe('OpenFinanceWebhookService', () => {
  beforeEach(() => jest.resetAllMocks());

  it('recusa segredo ausente', async () => {
    await expect(service.receive(undefined, body)).resolves.toBe('unauthorized');
    expect(create).not.toHaveBeenCalled();
  });

  it('recusa segredo errado, inclusive de tamanho diferente', async () => {
    await expect(service.receive('curto', body)).resolves.toBe('unauthorized');
    await expect(service.receive(SECRET.replace('a', 'b'), body)).resolves.toBe('unauthorized');
  });

  it('aceita o segredo anterior durante a rotacao', async () => {
    await expect(service.receive(PREVIOUS, body)).resolves.toBe('accepted');
  });

  it('ignora notificacao de outra aplicacao sem gravar', async () => {
    await expect(service.receive(SECRET, { ...body, clientId: 'outra' })).resolves.toBe('ignored');
    expect(create).not.toHaveBeenCalled();
  });

  it('ignora evento que nao interessa', async () => {
    await expect(service.receive(SECRET, { ...body, event: 'payment_intent/created' })).resolves.toBe('ignored');
    expect(create).not.toHaveBeenCalled();
  });

  it('ignora corpo fora do formato', async () => {
    await expect(service.receive(SECRET, { foo: 'bar' })).resolves.toBe('ignored');
  });

  it('grava no inbox so os identificadores conhecidos', async () => {
    await service.receive(SECRET, { ...body, paymentData: { cpf: '111.111.111-11' }, clientUserId: 'user-1' });

    expect(create).toHaveBeenCalledWith({
      data: {
        eventId: 'evt-1',
        event: 'transactions/updated',
        itemId: 'item-1',
        payload: { accountId: 'acc-1', transactionIds: ['tx-1'] },
      },
    });
  });

  it('aceita evento sem clientId, pois nem todo payload de exemplo o traz', async () => {
    const { clientId: _clientId, ...semClientId } = body;

    await expect(service.receive(SECRET, semClientId)).resolves.toBe('accepted');
  });

  it('trata reentrega do mesmo evento como sucesso', async () => {
    create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' }));

    await expect(service.receive(SECRET, body)).resolves.toBe('accepted');
  });

  it('propaga falha do banco para responder 5xx e a Pluggy reenviar', async () => {
    create.mockRejectedValue(new Error('banco fora'));

    await expect(service.receive(SECRET, body)).rejects.toThrow('banco fora');
  });
});
