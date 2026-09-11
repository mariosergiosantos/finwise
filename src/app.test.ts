jest.mock('./modules/notifications/notifications.service', () => ({
  notificationService: {
    createNotification: jest.fn(),
    getNotification: jest.fn(),
  },
}));

import { app } from './app';
import { notificationService } from './modules/notifications/notifications.service';
import { signInternalToken } from './lib/internal-jwt';

const validServiceHeader = { 'x-service-token': signInternalToken('notification-service') };

describe('app routes', () => {
  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects internal notification creation without service token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      payload: { channel: 'EMAIL', recipient: 'user@test.com', subject: 'Hi', body: 'Body' },
    });

    expect(response.statusCode).toBe(401);
  });

  it('queues a valid notification request', async () => {
    (notificationService.createNotification as jest.Mock).mockResolvedValue({
      id: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'QUEUED',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: validServiceHeader,
      payload: { channel: 'EMAIL', recipient: 'user@test.com', subject: 'Hi', body: 'Body' },
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      notificationId: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'QUEUED',
    });
  });

  it('rejects email requests without subject', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: validServiceHeader,
      payload: { channel: 'EMAIL', recipient: 'user@test.com', body: 'Body' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('returns notification status by id', async () => {
    (notificationService.getNotification as jest.Mock).mockResolvedValue({
      id: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      status: 'SENT',
      deliveryAttempts: [],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/internal/notifications/35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      headers: validServiceHeader,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'SENT' });
  });

  it('returns 404 for missing notifications', async () => {
    (notificationService.getNotification as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: '/internal/notifications/35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      headers: validServiceHeader,
    });

    expect(response.statusCode).toBe(404);
  });
});
