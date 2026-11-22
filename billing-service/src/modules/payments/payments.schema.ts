import { PlanType } from '@prisma/client';
import { z } from 'zod';

export const billingConfigResponseSchema = z.object({
  paymentsEnabled: z.boolean(),
  provider: z.enum(['stripe', 'mercadopago']),
  demoPlanChange: z.boolean(),
});

export const createCheckoutBodySchema = z.object({
  planType: z.nativeEnum(PlanType).describe('Plano pago a assinar (PRO ou FAMILY)'),
  couponCode: z.string().trim().min(1).optional().describe('Cupom promocional opcional'),
});

export const checkoutSessionResponseSchema = z.object({
  checkoutUrl: z.string().url(),
});

export const invoiceResponseSchema = z.object({
  id: z.string().uuid(),
  provider: z.string(),
  amount: z.number(),
  currency: z.string(),
  status: z.enum(['PAID', 'OPEN', 'FAILED', 'REFUNDED']),
  paidAt: z.string().nullable(),
  periodStart: z.string(),
  periodEnd: z.string(),
  hostedInvoiceUrl: z.string().nullable(),
});

export const invoicesListResponseSchema = z.array(invoiceResponseSchema);

export const cancelSubscriptionResponseSchema = z.object({
  message: z.string(),
  cancelAtPeriodEnd: z.boolean(),
});

export const webhookResponseSchema = z.object({
  received: z.boolean(),
});
