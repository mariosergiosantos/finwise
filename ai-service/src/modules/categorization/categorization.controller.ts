import type { FastifyReply, FastifyRequest } from 'fastify';
import { enforceAiConsent } from '../../lib/ai-consent';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { categorizationService } from './categorization.service';
import {
  categorizeSyncRequestSchema,
  extractRequestSchema,
  type CategorizeSyncRequest,
  type ExtractRequest,
} from './categorization.schema';

/**
 * POST /internal/categorize
 * Endpoint síncrono de categorização — chamado diretamente por serviços internos.
 * Verifica consentimento de IA e feature gate antes de processar.
 */
export async function categorizeSyncHandler(
  request: FastifyRequest<{ Body: CategorizeSyncRequest }>,
  reply: FastifyReply,
) {
  // Validado aqui, e não no schema da rota, para o verifyServiceToken/requireInternalIssuer
  // responderem 401/403 antes (mesmo padrão de extractTransactionsHandler). Sem isso, um
  // userId ausente/invalido chega ao findMany do Prisma como `userId: undefined`, que o
  // Prisma trata como "sem filtro" — reabrindo a leitura cross-tenant do achado 8.
  const parsed = categorizeSyncRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId, transactions, categories } = parsed.data;

  // 1. Verificar feature gate AI_CATEGORIZATION
  try {
    const hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION);
    if (!hasAccess) {
      return reply.status(402).send({ message: 'AI categorization not available on current plan.' });
    }
  } catch (err) {
    request.log.warn({ err, userId }, 'Billing service unavailable — skipping feature gate check');
    // fail-open: permite processar se o billing estiver indisponível
  }

  // 2. Verificar consentimento aiProcessing
  try {
    const consent = await getInternalUserConsent(userId);
    if (consent && !consent.aiProcessing) {
      return reply.status(403).send({ message: 'User has not consented to AI processing.' });
    }
  } catch (err) {
    request.log.error({ err, userId }, 'Auth service unavailable — blocking AI processing');
    return reply.status(503).send({ message: 'Não foi possível verificar o consentimento. Tente novamente.' });
  }

  // 3. Categorizar
  const results = await categorizationService.categorizeTransactionsBatch(
    transactions,
    userId,
    categories,
  );

  return reply.status(200).send({
    results,
    processedAt: new Date().toISOString(),
  });
}

/**
 * GET /internal/categorize/stats
 * Retorna estatísticas do cache de categorização.
 */
export async function categorizationStatsHandler(
  _request: FastifyRequest,
  reply: FastifyReply,
) {
  const { transactionCacheService } = await import('../../lib/transaction-cache.service');
  const stats = await transactionCacheService.getStats();
  return reply.status(200).send(stats);
}

/**
 * POST /internal/extract
 * Extrai transações de texto livre usando IA. Exige o consentimento aiProcessing do
 * dono do texto (bug 9); o core-finance manda o userId desde a correção do bug 9.
 */
export async function extractTransactionsHandler(
  request: FastifyRequest<{ Body: ExtractRequest }>,
  reply: FastifyReply,
) {
  // Validado aqui, e não no schema da rota, para o verifyServiceToken responder 401 antes.
  const parsed = extractRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Validation Error', errors: parsed.error.issues });
  }

  const { userId, text } = parsed.data;
  if (!(await enforceAiConsent(request, reply, userId))) {
    return reply;
  }

  const transactions = await categorizationService.extractTransactionsFromText(text);
  return reply.status(200).send({ transactions });
}
