jest.mock('./lib/prisma', () => ({
  prisma: {
    account: {
      findUnique: jest.fn(),
    },
  },
}));

import { app } from './app';
import { prisma } from './lib/prisma';

describe('app — corpo vazio em requisicoes sem payload', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  // O client (finwise-hub/admin-hub) sempre manda Content-Type: application/json, mesmo em
  // requisicoes sem corpo como um DELETE. O parser default do Fastify rejeita isso com 400
  // antes de chegar na rota; a app precisa de um parser tolerante a corpo vazio.
  it('nao rejeita um DELETE sem corpo com Content-Type: application/json', async () => {
    (prisma.account.findUnique as jest.Mock).mockResolvedValue(null);

    const token = app.jwt.sign({ id: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1' });

    const response = await app.inject({
      method: 'DELETE',
      url: '/accounts/b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
    });

    // A rota e alcancada (404 porque o mock devolve null) — nao o 400 do parser de corpo.
    expect(response.statusCode).toBe(404);
    expect(response.json()).not.toEqual(
      expect.objectContaining({
        message: expect.stringContaining('Body cannot be empty'),
      }),
    );
  });
});
