import { PlanType } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { billingService } from './billing.service';
import { familyService } from './family.service';
import {
  acceptInviteParamsSchema,
  activateTrialBodySchema,
  applyCouponSchema,
  declineInviteParamsSchema,
  inviteMemberBodySchema,
  removeMemberParamsSchema,
  updateCurrentPlanSchema,
} from './billing.schema';

export class BillingController {
  static async listPlans(_request: FastifyRequest, reply: FastifyReply) {
    const plans = await billingService.listPlans();
    return reply.send(plans);
  }

  static async getMySubscription(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const info = await billingService.getSubscriptionInfo(userId);
    return reply.send(info);
  }

  static async activateTrial(
    request: FastifyRequest<{ Body: z.infer<typeof activateTrialBodySchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const planType = activateTrialBodySchema.parse(request.body)?.planType ?? PlanType.PRO;
    const result = await billingService.activateTrial(userId, planType);

    if (!result.success) {
      return reply.status(409).send({ message: result.reason });
    }

    const daysLeft = Math.ceil((result.trialEndsAt.getTime() - Date.now()) / 86_400_000);

    return reply.status(201).send({
      message: `Trial de 7 dias do plano ${result.planName} ativado com sucesso!`,
      trialEndsAt: result.trialEndsAt.toISOString(),
      daysLeft,
    });
  }

  static async updateCurrentPlan(
    request: FastifyRequest<{ Body: z.infer<typeof updateCurrentPlanSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { planType } = updateCurrentPlanSchema.parse(request.body);
    const result = await billingService.updateCurrentPlan(userId, planType);

    if ('planNotFound' in result) {
      return reply.status(404).send({ message: 'Plano não encontrado.' });
    }

    if ('checkoutRequired' in result) {
      return reply.status(402).send({
        message: 'Planos pagos exigem checkout. Use POST /subscriptions/checkout.',
        checkoutRequired: true,
      });
    }

    if ('paidPlanUnavailable' in result) {
      return reply.status(403).send({
        message: 'A assinatura dos planos pagos ainda não está disponível. Experimente o teste grátis de 7 dias.',
        paidPlanUnavailable: true,
      });
    }

    if ('providerCancelFailed' in result) {
      return reply.status(502).send({
        message: 'Não foi possível cancelar a cobrança no gateway de pagamento. Seu plano não foi alterado; tente novamente.',
      });
    }

    return reply.send(result.userResponse);
  }

  static async inviteFamilyMember(
    request: FastifyRequest<{ Body: z.infer<typeof inviteMemberBodySchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: ownerId } = request.user as { sub: string };
    const { email } = inviteMemberBodySchema.parse(request.body);
    const result = await billingService.inviteFamilyMember(ownerId, email);

    if (!result.success) {
      return reply.status(409).send({ message: result.reason });
    }

    return reply.status(201).send({
      message: 'Convite enviado com sucesso.',
      memberId: result.memberId,
    });
  }

  static async acceptFamilyInvite(
    request: FastifyRequest<{ Params: z.infer<typeof acceptInviteParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { memberId } = acceptInviteParamsSchema.parse(request.params);
    const result = await billingService.acceptFamilyInvite(userId, memberId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.send({ message: 'Convite aceito! Você agora faz parte do grupo familiar.' });
  }

  static async removeFamilyMember(
    request: FastifyRequest<{ Params: z.infer<typeof removeMemberParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: ownerId } = request.user as { sub: string };
    const { memberId } = removeMemberParamsSchema.parse(request.params);
    const result = await billingService.removeFamilyMember(ownerId, memberId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.status(204).send();
  }

  static async getMyFamily(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const group = await familyService.getGroupForUser(userId);
    return reply.send({ group });
  }

  static async listMyFamilyInvites(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const invites = await familyService.listPendingInvites(userId);
    return reply.send({ invites });
  }

  static async declineFamilyInvite(
    request: FastifyRequest<{ Params: z.infer<typeof declineInviteParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { memberId } = declineInviteParamsSchema.parse(request.params);
    const result = await familyService.declineInvite(userId, memberId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.send({ message: 'Convite recusado.' });
  }

  static async leaveFamily(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await familyService.leaveGroup(userId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.send({ message: 'Você saiu do grupo familiar.' });
  }

  static async applyCoupon(
    request: FastifyRequest<{ Body: z.infer<typeof applyCouponSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { couponCode } = applyCouponSchema.parse(request.body);
    const result = await billingService.applyCoupon(userId, couponCode);

    if (!result.success) {
      return reply.status(result.statusCode).send({ message: result.reason });
    }

    return reply.status(201).send({
      message: 'Cupom aplicado com sucesso.',
      couponCode: result.couponCode,
      promotionName: result.promotionName,
      discountAmount: result.discountAmount,
    });
  }
}
