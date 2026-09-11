import { z } from 'zod';

export const dashboardMetricsQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(12).optional(),
});

export type DashboardMetricsQuery = z.infer<typeof dashboardMetricsQuerySchema>;
