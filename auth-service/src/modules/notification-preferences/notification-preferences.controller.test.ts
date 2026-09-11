jest.mock('./notification-preferences.service', () => {
  const actual = jest.requireActual('./notification-preferences.service');
  return {
    ...actual,
    notificationPreferencesService: {
      getOrDefault: jest.fn(),
      upsert: jest.fn(),
    },
  };
});

import { notificationPreferencesService } from './notification-preferences.service';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { MissingPhoneNumberError } from './notification-preferences.service';

function createReply() {
  const reply = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn(),
  };
  return reply;
}

describe('NotificationPreferencesController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getMine', () => {
    it('returns the preferences for the authenticated user', async () => {
      const preferences = {
        phoneNumber: null,
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: null,
      };
      (notificationPreferencesService.getOrDefault as jest.Mock).mockResolvedValue(preferences);
      const reply = createReply();

      await NotificationPreferencesController.getMine(
        { user: { sub: 'user-1' } } as any,
        reply as any,
      );

      expect(notificationPreferencesService.getOrDefault).toHaveBeenCalledWith('user-1');
      expect(reply.send).toHaveBeenCalledWith(preferences);
    });
  });

  describe('updateMine', () => {
    it('updates preferences and returns the result', async () => {
      const updated = {
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: '2026-09-11T00:00:00.000Z',
      };
      (notificationPreferencesService.upsert as jest.Mock).mockResolvedValue(updated);
      const reply = createReply();

      await NotificationPreferencesController.updateMine(
        { user: { sub: 'user-1' }, body: { phoneNumber: '+5511999999999', smsEnabled: true } } as any,
        reply as any,
      );

      expect(notificationPreferencesService.upsert).toHaveBeenCalledWith('user-1', {
        phoneNumber: '+5511999999999',
        smsEnabled: true,
      });
      expect(reply.send).toHaveBeenCalledWith(updated);
    });

    it('returns 400 when the service rejects with MissingPhoneNumberError', async () => {
      (notificationPreferencesService.upsert as jest.Mock).mockRejectedValue(new MissingPhoneNumberError());
      const reply = createReply();

      await NotificationPreferencesController.updateMine(
        { user: { sub: 'user-1' }, body: { smsEnabled: true } } as any,
        reply as any,
      );

      expect(reply.status).toHaveBeenCalledWith(400);
      expect(reply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.any(String) }),
      );
    });

    it('rejects an invalid phone number before calling the service', async () => {
      const reply = createReply();

      await expect(
        NotificationPreferencesController.updateMine(
          { user: { sub: 'user-1' }, body: { phoneNumber: 'not-a-phone', smsEnabled: true } } as any,
          reply as any,
        ),
      ).rejects.toThrow();

      expect(notificationPreferencesService.upsert).not.toHaveBeenCalled();
    });

    it('rethrows unexpected errors from the service', async () => {
      (notificationPreferencesService.upsert as jest.Mock).mockRejectedValue(new Error('db down'));
      const reply = createReply();

      await expect(
        NotificationPreferencesController.updateMine(
          { user: { sub: 'user-1' }, body: {} } as any,
          reply as any,
        ),
      ).rejects.toThrow('db down');
    });
  });
});
