import { prisma } from '../../lib/prisma';
import type {
  NotificationPreferencesResponse,
  UpdateNotificationPreferencesInput,
} from './notification-preferences.schema';

/**
 * Erro de dominio: tentativa de habilitar SMS e/ou WhatsApp sem um telefone
 * valido cadastrado. Mapeado para HTTP 400 no controller.
 */
export class MissingPhoneNumberError extends Error {
  statusCode = 400;

  constructor() {
    super('E necessario um telefone valido (E.164) para habilitar SMS ou WhatsApp.');
    this.name = 'MissingPhoneNumberError';
  }
}

const DEFAULT_PREFERENCES: Omit<NotificationPreferencesResponse, 'updatedAt'> = {
  phoneNumber: null,
  emailEnabled: true,
  smsEnabled: false,
  whatsappEnabled: false,
  pushEnabled: false,
};

export class NotificationPreferencesService {
  async getOrDefault(userId: string): Promise<NotificationPreferencesResponse> {
    const record = await prisma.notificationPreference.findUnique({ where: { userId } });

    if (!record) {
      return { ...DEFAULT_PREFERENCES, updatedAt: null };
    }

    return {
      phoneNumber: record.phoneNumber,
      emailEnabled: record.emailEnabled,
      smsEnabled: record.smsEnabled,
      whatsappEnabled: record.whatsappEnabled,
      pushEnabled: record.pushEnabled,
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async upsert(
    userId: string,
    updates: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesResponse> {
    const current = await this.getOrDefault(userId);

    const merged = {
      phoneNumber: updates.phoneNumber !== undefined ? updates.phoneNumber : current.phoneNumber,
      emailEnabled: updates.emailEnabled ?? current.emailEnabled,
      smsEnabled: updates.smsEnabled ?? current.smsEnabled,
      whatsappEnabled: updates.whatsappEnabled ?? current.whatsappEnabled,
    };

    if ((merged.smsEnabled || merged.whatsappEnabled) && !merged.phoneNumber) {
      throw new MissingPhoneNumberError();
    }

    // pushEnabled nunca e definido aqui: fica de fora do payload de create/update,
    // permanecendo sempre no default do model (false) — Push ainda nao e suportado.
    const record = await prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...merged },
      update: merged,
    });

    return {
      phoneNumber: record.phoneNumber,
      emailEnabled: record.emailEnabled,
      smsEnabled: record.smsEnabled,
      whatsappEnabled: record.whatsappEnabled,
      pushEnabled: record.pushEnabled,
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}

export const notificationPreferencesService = new NotificationPreferencesService();
