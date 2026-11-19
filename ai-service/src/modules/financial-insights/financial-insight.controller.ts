import type { FastifyReply, FastifyRequest } from 'fastify';
import { enforceAiConsent } from '../../lib/ai-consent';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import {
  coreFinanceServiceClient,
  InvalidInsightsContextError,
  parseInsightsContext,
  type InsightsContext,
} from '../../lib/core-finance-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { InvalidAiResponseError } from './financial-insight.errors';
import {
  generateFinancialInsightsRequestSchema,
  getFinancialInsightsQuerySchema,
  type GenerateFinancialInsightsRequest,
} from './financial-insight.schema';
import { financialInsightsService } from './financial-insight.service';

// ─── Internal (service-to-service, called by core-finance-service) ────────────

export async function generateFinancialInsightsHandler(
  request: FastifyRequest<{ Body: GenerateFinancialInsightsRequest }>,
  reply: FastifyReply,
) {
  // Validado aqui, e não no schema da rota, para o verifyServiceToken responder 401 antes.
  const parsed = generateFinancialInsightsRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId } = parsed.data;
  // Mesmo parse tolerante do cliente do core: sinal malformado sai, contexto antigo segue valendo.
  let context: InsightsContext;
  try {
    ({ context } = parseInsightsContext(parsed.data.context));
  } catch {
    // parseInsightsContext só lança InvalidInsightsContextError.
    return reply.status(400).send({
      message: 'Validation Error',
      errors: [{ path: ['context'], message: 'Contexto de insights inválido' }],
    });
  }

  if (!(await enforceAiConsent(request, reply, userId))) {
    return reply;
  }

  const insights = await financialInsightsService.generate(userId, context);
  return reply.status(200).send({ insights });
}

export async function getFinancialInsightsHandler(
  request: FastifyRequest<{ Querystring: { userId?: string } }>,
  reply: FastifyReply,
) {
  // Sem validação aqui, request.query.userId chegaria undefined e o Prisma ignoraria
  // o filtro `where: { userId }`, devolvendo os insights de todos os usuários (bug 15).
  const parsed = getFinancialInsightsQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId } = parsed.data;
  const insights = await financialInsightsService.getRecent(userId);
  return reply.status(200).send({ insights });
}

// ─── Public (JWT-authenticated, called directly by the frontend) ──────────────

export async function listInsightsForUserHandler(request: FastifyRequest, reply: FastifyReply) {
  const user = request.user as { sub: string };
  const insights = await financialInsightsService.getRecent(user.sub);
  return reply.status(200).send(insights);
}

export async function generateInsightsForUserHandler(request: FastifyRequest, reply: FastifyReply) {
  const { sub: userId } = request.user as { sub: string };

  // O plano vem do billing, não do JWT: o token só é renovado a cada 15 min e
  // continuaria dizendo FREE logo depois do upgrade (bug 7). Fail-closed: sem o
  // billing não há como saber se o usuário pode gastar IA.
  let hasAccess: boolean;
  try {
    hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION);
  } catch (err) {
    request.log.error({ err, userId }, 'Billing service unavailable — blocking AI insights');
    return reply.status(503).send({ message: 'Não foi possível verificar o seu plano. Tente novamente.' });
  }

  if (!hasAccess) {
    return reply.status(402).send({ message: 'Insights de IA disponíveis apenas nos planos Pro e Família.' });
  }

  // LGPD: sem consentimento aiProcessing nenhum dado do usuário vai para a IA (bug 9).
  if (!(await enforceAiConsent(request, reply, userId))) {
    return reply;
  }

  try {
    const context = await coreFinanceServiceClient.getAnalyticsContext(userId);
    const insights = await financialInsightsService.generate(userId, context);
    return reply.status(200).send(insights);
  } catch (err) {
    if (err instanceof InvalidAiResponseError) {
      request.log.warn({ err, userId }, 'AI returned an invalid insights response');
      return reply.status(502).send({ message: err.message });
    }
    // Contexto do core inválido ou do formato antigo: nada foi apagado; 502, não 500.
    if (err instanceof InvalidInsightsContextError) {
      request.log.warn({ err, userId }, 'core-finance returned an invalid insights context');
      return reply.status(502).send({ message: 'Não foi possível gerar os insights agora. Tente novamente.' });
    }
    request.log.error({ err, userId }, 'Failed to generate AI insights');
    return reply.status(500).send({ message: 'Erro ao gerar insights financeiros.' });
  }
}
