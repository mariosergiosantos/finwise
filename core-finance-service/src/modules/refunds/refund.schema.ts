import { z } from 'zod';

export const refundParamsSchema = z.object({ id: z.string().uuid() });

export const refundCandidatesQuerySchema = z.object({ search: z.string().trim().max(100).optional() });

// 60: um estorno pode cobrir todas as parcelas de uma compra.
export const refundLinkSchema = z.object({ originalIds: z.array(z.string().uuid()).min(1).max(60) });
