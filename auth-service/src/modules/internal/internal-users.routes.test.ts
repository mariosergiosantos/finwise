jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
  },
}));

import { app } from '../../app';
import { prisma } from '../../lib/prisma';
import { internalServiceHeader } from '../../test/integration/helpers/auth';

const userId = '11111111-1111-4111-8111-111111111111';

describe('GET /internal/users/:id/notification-preferences', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}/notification-preferences`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('returns default preferences (200) when the user has no notification-preference row', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: userId });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}/notification-preferences`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      userId,
      notificationPreferences: {
        phoneNumber: null,
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: null,
      },
    });
  });
});
