import { z } from 'zod';

export const E164_REGEX = /^\+[1-9]\d{6,14}$/;

export const updateNotificationPreferencesSchema = z.object({
  phoneNumber: z.string().regex(E164_REGEX).nullable().optional().describe('Telefone em formato E.164 (ex.: +5511999999999)'),
  emailEnabled: z.boolean().optional().describe('Notificacoes por e-mail habilitadas'),
  smsEnabled: z.boolean().optional().describe('Notificacoes por SMS habilitadas'),
  whatsappEnabled: z.boolean().optional().describe('Notificacoes por WhatsApp habilitadas'),
});

export type UpdateNotificationPreferencesInput = z.infer<typeof updateNotificationPreferencesSchema>;

// updatedAt e nullable porque `getOrDefault` pode retornar os defaults do model
// sem que exista linha correspondente em `notification_preferences` (ver service).
export const notificationPreferencesResponseSchema = z.object({
  phoneNumber: z.string().nullable(),
  emailEnabled: z.boolean(),
  smsEnabled: z.boolean(),
  whatsappEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  updatedAt: z.string().nullable(),
});

export type NotificationPreferencesResponse = z.infer<typeof notificationPreferencesResponseSchema>;
