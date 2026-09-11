import { z } from 'zod';

export const metricsQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(12).default(6),
});

const subscriberBreakdownSchema = z.object({
  total: z.number().int(),
  pro: z.number().int(),
  family: z.number().int(),
});

const churnSchema = z.object({
  periodDays: z.number().int(),
  canceledCount: z.number().int(),
  scheduledCancellations: z.number().int(),
  ratePercent: z.number().nullable(),
});

const snapshotSchema = z.object({
  mrr: z.number(),
  activeSubscribers: subscriberBreakdownSchema,
  trialSubscribers: subscriberBreakdownSchema,
  churn: churnSchema,
  arpu: z.number().nullable(),
  ltv: z.number().nullable(),
});

const revenueMonthSchema = z.object({
  month: z.string(),
  totalPaid: z.number(),
  invoiceCount: z.number().int(),
});

export const metricsResponseSchema = z.object({
  snapshot: snapshotSchema,
  revenueByMonth: z.array(revenueMonthSchema),
  generatedAt: z.string(),
});

export type MetricsQuery = z.infer<typeof metricsQuerySchema>;
export type MetricsResponse = z.infer<typeof metricsResponseSchema>;
