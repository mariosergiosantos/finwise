import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { paymentService } from './payment.service';
import { createCheckoutBodySchema } from './payments.schema';

export class PaymentsController {
  static async getConfig(_request: FastifyRequest, reply: FastifyReply) {
    return reply.send(paymentService.getConfig());
  }

  static async createCheckout(
    request: FastifyRequest<{ Body: z.infer<typeof createCheckoutBodySchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { planType, couponCode } = createCheckoutBodySchema.parse(request.body);
    const result = await paymentService.createCheckout(userId, planType, couponCode);

    if (!result.success) {
      return reply.status(result.statusCode).send({ message: result.reason });
    }

    return reply.status(201).send({ checkoutUrl: result.checkoutUrl });
  }

  static async getInvoices(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const invoices = await paymentService.getInvoices(userId);
    return reply.send(invoices);
  }

  static async cancelSubscription(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await paymentService.cancelSubscription(userId);

    if (!result.success) {
      return reply.status(result.statusCode).send({ message: result.reason });
    }

    return reply.send({
      message: 'Assinatura marcada para cancelamento ao fim do período vigente.',
      cancelAtPeriodEnd: result.cancelAtPeriodEnd,
    });
  }

  static async reactivateSubscription(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await paymentService.reactivateSubscription(userId);

    if (!result.success) {
      return reply.status(result.statusCode).send({ message: result.reason });
    }

    return reply.send({ message: 'Cancelamento desfeito: a assinatura volta a renovar.', cancelAtPeriodEnd: result.cancelAtPeriodEnd });
  }

  static async handleWebhook(request: FastifyRequest, reply: FastifyReply) {
    // Rota registrada num contexto com parser dedicado (ver webhook-raw-body.plugin.ts):
    // request.body chega como a string crua do corpo, sem passar por JSON.parse do Fastify —
    // necessário para verificar a assinatura HMAC do provider antes de confiar no conteúdo.
    const rawBody = request.body as string;
    const result = await paymentService.handleWebhook(rawBody, request.headers as Record<string, string | undefined>);

    if (result.statusCode === 401) {
      return reply.status(401).send({ message: 'Assinatura do webhook inválida.' });
    }

    // Outra entrega do mesmo evento ainda o processa: não-2xx para o provedor reenviar depois (BIL-02).
    if (result.statusCode === 409) {
      return reply.status(409).send({ message: 'Evento em processamento; tente novamente.' });
    }

    return reply.status(200).send({ received: true });
  }
}
