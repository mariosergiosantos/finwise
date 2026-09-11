jest.mock('../../lib/prisma', () => ({
  prisma: {
    notificationPreference: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import {
  MissingPhoneNumberError,
  NotificationPreferencesService,
} from './notification-preferences.service';

const userId = 'user-1';

describe('NotificationPreferencesService', () => {
  let service: NotificationPreferencesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationPreferencesService();
  });

  describe('getOrDefault', () => {
    it('returns the model defaults without creating a row when none exists', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.getOrDefault(userId);

      expect(result).toEqual({
        phoneNumber: null,
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: null,
      });
      expect(prisma.notificationPreference.upsert).not.toHaveBeenCalled();
    });

    it('returns the persisted row when it exists', async () => {
      const updatedAt = new Date('2026-09-11T10:00:00.000Z');
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt,
      });

      const result = await service.getOrDefault(userId);

      expect(result).toEqual({
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: updatedAt.toISOString(),
      });
    });
  });

  describe('upsert', () => {
    it('merges updates onto the current state and persists them', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: null,
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-01T00:00:00.000Z'),
      });
      (prisma.notificationPreference.upsert as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: null,
        emailEnabled: false,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-11T00:00:00.000Z'),
      });

      const result = await service.upsert(userId, { emailEnabled: false });

      expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith({
        where: { userId },
        create: { userId, phoneNumber: null, emailEnabled: false, smsEnabled: false, whatsappEnabled: false },
        update: { phoneNumber: null, emailEnabled: false, smsEnabled: false, whatsappEnabled: false },
      });
      expect(result.emailEnabled).toBe(false);
    });

    it('throws MissingPhoneNumberError when enabling SMS without a phone number', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.upsert(userId, { smsEnabled: true })).rejects.toThrow(MissingPhoneNumberError);
      expect(prisma.notificationPreference.upsert).not.toHaveBeenCalled();
    });

    it('throws MissingPhoneNumberError when enabling WhatsApp without a phone number', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.upsert(userId, { whatsappEnabled: true })).rejects.toThrow(MissingPhoneNumberError);
      expect(prisma.notificationPreference.upsert).not.toHaveBeenCalled();
    });

    it('allows enabling SMS when a phone number is provided in the same update', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.notificationPreference.upsert as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-11T00:00:00.000Z'),
      });

      const result = await service.upsert(userId, { phoneNumber: '+5511999999999', smsEnabled: true });

      expect(result.smsEnabled).toBe(true);
      expect(result.phoneNumber).toBe('+5511999999999');
    });

    it('allows enabling SMS when a phone number already exists on the record', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-01T00:00:00.000Z'),
      });
      (prisma.notificationPreference.upsert as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-11T00:00:00.000Z'),
      });

      const result = await service.upsert(userId, { smsEnabled: true });

      expect(result.smsEnabled).toBe(true);
    });

    it('throws MissingPhoneNumberError when explicitly clearing the phone while SMS stays enabled', async () => {
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
        userId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: true,
        whatsappEnabled: false,
        pushEnabled: false,
        updatedAt: new Date('2026-09-01T00:00:00.000Z'),
      });

      await expect(service.upsert(userId, { phoneNumber: null })).rejects.toThrow(MissingPhoneNumberError);
    });
  });
});
