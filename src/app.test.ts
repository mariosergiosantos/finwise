jest.mock('./lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

import { app } from './app';
import { prisma } from './lib/prisma';

describe('app.authenticate', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a valid JWT when the user is soft-deleted', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      deletedAt: new Date(),
    });

    const token = app.jwt.sign({
      sub: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1',
      email: 'deleted@example.com',
      planType: 'FREE',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ message: 'Unauthorized' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1' },
      select: { id: true, deletedAt: true },
    });
  });
});
