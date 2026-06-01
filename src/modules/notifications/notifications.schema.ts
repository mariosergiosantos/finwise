import { z } from 'zod';

export const notificationChannelSchema = z.enum(['EMAIL', 'SMS', 'WHATSAPP', 'PUSH']);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const notificationStatusSchema = z.enum(['QUEUED', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED']);
export type NotificationStatus = z.infer<typeof notificationStatusSchema>;

const jsonRecordSchema = z.record(z.string(), z.unknown());

export const createNotificationBodySchema = z.object({
  channel: notificationChannelSchema,
  recipient: z.string().min(1),
  subject: z.string().min(1).optional(),
  body: z.string().min(1),
  templateKey: z.string().min(1).optional(),
  templateData: jsonRecordSchema.optional(),
  metadata: jsonRecordSchema.optional(),
  idempotencyKey: z.string().min(1).max(120).optional(),
}).superRefine((data, ctx) => {
  if (data.channel === 'EMAIL' && !data.subject) {
    ctx.addIssue({
      code: 'custom',
      path: ['subject'],
      message: 'subject is required for EMAIL notifications.',
    });
  }
});

export type CreateNotificationInput = z.infer<typeof createNotificationBodySchema>;

export const notificationParamsSchema = z.object({
  id: z.string().uuid(),
});
