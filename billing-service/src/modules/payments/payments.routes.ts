import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PaymentsController } from './payments.controller';
import { registerRawBodyParser } from './webhook-raw-body';
import {
  billingConfigResponseSchema,
  cancelSubscriptionResponseSchema,
  checkoutSessionResponseSchema,
  createCheckoutBodySchema,
  invoicesListResponseSchema,
  webhookResponseSchema,
} from './payments.schema';

export async function paymentsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/billing/config', {
    schema: {
      tags: ['Billing'],
      summary: 'Configuração pública de billing',
      description: 'Indica se o billing real (gateway de pagamento) está habilitado neste ambiente.',
      response: { 200: billingConfigResponseSchema },
    },
  }, PaymentsController.getConfig);

  typedApp.register(async (protectedApp) => {
    const protectedTyped = protectedApp.withTypeProvider<ZodTypeProvider>();

    protectedTyped.post('/subscriptions/checkout', {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Criar sessão de checkout',
        description: 'Cria uma sessão de checkout hospedada no gateway de pagamento para um plano pago.',
        security: [{ bearerAuth: [] }],
        body: createCheckoutBodySchema,
        response: {
          201: checkoutSessionResponseSchema,
          400: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
          409: z.object({ message: z.string() }),
          422: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, PaymentsController.createCheckout);

    protectedTyped.get('/subscriptions/me/invoices', {
      schema: {
        tags: ['Billing'],
        summary: 'Listar faturas do usuário',
        description: 'Retorna o histórico de faturas do usuário autenticado, mais recente primeiro.',
        security: [{ bearerAuth: [] }],
        response: { 200: invoicesListResponseSchema },
      },
      preHandler: [app.authenticate],
    }, PaymentsController.getInvoices);

    protectedTyped.post('/subscriptions/me/cancel', {
      schema: {
        tags: ['Billing'],
        summary: 'Cancelar assinatura',
        description: 'Agenda o cancelamento da assinatura paga para o fim do período vigente.',
        security: [{ bearerAuth: [] }],
        response: {
          200: cancelSubscriptionResponseSchema,
          404: z.object({ message: z.string() }),
          409: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, PaymentsController.cancelSubscription);

    protectedTyped.post('/subscriptions/me/reactivate', {
      schema: {
        tags: ['Billing'],
        summary: 'Reativar assinatura cancelada',
        description: 'Desfaz o cancelamento agendado para o fim do período vigente (a assinatura volta a renovar).',
        security: [{ bearerAuth: [] }],
        response: {
          200: cancelSubscriptionResponseSchema,
          404: z.object({ message: z.string() }),
          409: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, PaymentsController.reactivateSubscription);
  });

  // Contexto isolado: só aqui o corpo chega cru (ver webhook-raw-body.ts), necessário para
  // verificar a assinatura HMAC do gateway. Rota pública — o próprio gateway é o chamador.
  // O parser é registrado nesta MESMA closure (não via um `.register()` filho) para não cair
  // no encapsulamento de plugins do Fastify — ver comentário em webhook-raw-body.ts.
  typedApp.register(async (webhookApp) => {
    registerRawBodyParser(webhookApp);
    const webhookTyped = webhookApp.withTypeProvider<ZodTypeProvider>();

    webhookTyped.post('/webhooks/payments', {
      schema: {
        tags: ['Billing'],
        summary: 'Webhook do gateway de pagamento',
        description: 'Recebe eventos assinados do provider (Stripe ou Mercado Pago) e sincroniza cobrança/acesso.',
        response: {
          200: webhookResponseSchema,
          401: z.object({ message: z.string() }),
          409: z.object({ message: z.string() }),
        },
      },
    }, PaymentsController.handleWebhook);
  });
}
