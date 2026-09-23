jest.mock('../auth/auth.service', () => ({
  authService: {
    getInternalUserById: jest.fn(),
    getInternalUserByEmail: jest.fn(),
    getInternalUsersByIds: jest.fn(),
  },
}));

jest.mock('../privacy/privacy.service', () => ({
  privacyService: {
    getConsentSnapshot: jest.fn(),
  },
}));

jest.mock('../notification-preferences/notification-preferences.service', () => ({
  notificationPreferencesService: {
    getOrDefault: jest.fn(),
  },
}));

import { authService } from '../auth/auth.service';
import { privacyService } from '../privacy/privacy.service';
import { notificationPreferencesService } from '../notification-preferences/notification-preferences.service';
import { InternalUsersController } from './internal-users.controller';

function createReply() {
  const reply = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn(),
  };

  return reply;
}

describe('InternalUsersController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns users snapshots for a deduplicated batch of ids', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const users = [{ id, email: 'user@example.com', displayName: 'User' }];
    (authService.getInternalUsersByIds as jest.Mock).mockResolvedValue(users);
    const reply = createReply();

    await InternalUsersController.getBatch({ body: { ids: [id, id] } } as any, reply as any);

    expect(authService.getInternalUsersByIds).toHaveBeenCalledWith([id]);
    expect(reply.send).toHaveBeenCalledWith({ users });
  });

  it('returns 404 when lookup by email does not find an active user', async () => {
    (authService.getInternalUserByEmail as jest.Mock).mockResolvedValue(null);
    const reply = createReply();

    await InternalUsersController.getByEmail(
      { query: { email: 'missing@example.com' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
    expect(reply.send).toHaveBeenCalledWith({ message: 'User not found.' });
  });

  it('returns the active user snapshot when lookup by email succeeds', async () => {
    const user = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'user@example.com',
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (authService.getInternalUserByEmail as jest.Mock).mockResolvedValue(user);
    const reply = createReply();

    await InternalUsersController.getByEmail(
      { query: { email: 'user@example.com' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith(user);
  });

  it('returns consent snapshot for internal consent lookup', async () => {
    (authService.getInternalUserById as jest.Mock).mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
    });
    (privacyService.getConsentSnapshot as jest.Mock).mockResolvedValue({
      aiProcessing: true,
    });
    const reply = createReply();

    await InternalUsersController.getConsent(
      { params: { id: '11111111-1111-4111-8111-111111111111' } } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({
      userId: '11111111-1111-4111-8111-111111111111',
      consents: { aiProcessing: true },
    });
  });

  it('returns 404 for notification preferences lookup when user does not exist', async () => {
    (authService.getInternalUserById as jest.Mock).mockResolvedValue(null);
    const reply = createReply();

    await InternalUsersController.getNotificationPreferences(
      { params: { id: '11111111-1111-4111-8111-111111111111' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
    expect(reply.send).toHaveBeenCalledWith({ message: 'User not found.' });
    expect(notificationPreferencesService.getOrDefault).not.toHaveBeenCalled();
  });

  it('returns default notification preferences snapshot for internal lookup', async () => {
    (authService.getInternalUserById as jest.Mock).mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
    });
    (notificationPreferencesService.getOrDefault as jest.Mock).mockResolvedValue({
      phoneNumber: null,
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      pushEnabled: false,
      updatedAt: null,
    });
    const reply = createReply();

    await InternalUsersController.getNotificationPreferences(
      { params: { id: '11111111-1111-4111-8111-111111111111' } } as any,
      reply as any,
    );

    expect(notificationPreferencesService.getOrDefault).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(reply.send).toHaveBeenCalledWith({
      userId: '11111111-1111-4111-8111-111111111111',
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
