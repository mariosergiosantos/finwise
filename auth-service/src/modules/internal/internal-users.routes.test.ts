jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
  },
}));

import { app } from '../../app';
import { prisma } from '../../lib/prisma';
import { internalServiceHeader } from '../../test/integration/helpers/auth';

const userId = '11111111-1111-4111-8111-111111111111';

beforeAll(async () => {
  await app.ready();
});

afterEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('GET /internal/users/:id/notification-preferences', () => {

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

describe('GET /internal/users/by-email — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/users/by-email?email=user@example.com',
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/users/by-email?email=user@example.com',
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows an issuer in the allowlist to proceed past the guard', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: '/internal/users/by-email?email=user@example.com',
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).not.toBe(403);
    expect(response.statusCode).not.toBe(401);
  });
});

describe('GET /internal/users/:id — allowlist de emissor', () => {
  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}`,
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows an issuer in the allowlist to proceed past the guard', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).not.toBe(403);
    expect(response.statusCode).not.toBe(401);
  });
});

describe('GET /internal/users/:id/consent — allowlist de emissor', () => {
  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}/consent`,
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows an issuer in the allowlist to proceed past the guard', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}/consent`,
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).not.toBe(403);
    expect(response.statusCode).not.toBe(401);
  });
});

describe('GET /internal/users/:id/notification-preferences — allowlist de emissor', () => {
  it('rejects an issuer outside the allowlist (403)', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: userId });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/users/${userId}/notification-preferences`,
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(403);
  });
});

describe('POST /internal/users/batch', () => {

  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/users/batch',
      payload: { ids: [userId] },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/users/batch',
      payload: { ids: [userId] },
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('rejects more than 10 ids (400)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/users/batch',
      payload: { ids: Array.from({ length: 11 }, () => userId) },
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(400);
  });

  it('returns users with display names (200)', async () => {
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      { id: userId, email: 'user@example.com', profile: { displayName: 'User' } },
    ]);

    const response = await app.inject({
      method: 'POST',
      url: '/internal/users/batch',
      payload: { ids: [userId] },
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      users: [{ id: userId, email: 'user@example.com', displayName: 'User' }],
    });
  });
});
