import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env';
import { enforceAiConsent } from '../../lib/ai-consent';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { acquireTurnLock, refundQuota, releaseTurnLock, reserveDailyQuota, type QuotaReservation } from './chat-limits';
import { ChatBusyError, ChatError, ChatQuotaExceededError, ConversationNotFoundError, wasAiConsumed } from './chat.errors';
import { chatRepository } from './chat.repository';
import type { PostMessageBody } from './chat.schema';
import { chatService } from './chat.service';

const userIdOf = (request: FastifyRequest): string => (request.user as { sub: string }).sub;

function sendChatError(reply: FastifyReply, error: ChatError) {
  if (error instanceof ChatQuotaExceededError) {
    reply.header('Retry-After', String(error.retryAfterSeconds));
  }
  return reply.status(error.statusCode).send({ message: error.message, ...(error.code ? { code: error.code } : {}) });
}

/**
 * POST /ai-chat/messages — uma pergunta do usuario. Ordem das barreiras (da mais barata para a
 * mais cara, e todas ANTES de qualquer dado sair para a IA): plano -> consentimento LGPD ->
 * cota diaria -> uma pergunta por vez -> o turno em si.
 */
export async function postMessageHandler(request: FastifyRequest<{ Body: PostMessageBody }>, reply: FastifyReply) {
  const userId = userIdOf(request);
  const { conversationId, content, scope } = request.body;

  // O plano vem do billing, nao do JWT (que so renova a cada 15 min). Fail-closed.
  let features: Set<string>;
  try {
    const subscription = await billingFeatureGateClient.getSubscriptionInfo(userId);
    features = new Set(subscription.features.map((feature) => feature.featureKey));
  } catch (err) {
    request.log.error({ err, userId }, 'Billing service unavailable — blocking AI chat');
    return reply.status(503).send({ message: 'Não foi possível verificar o seu plano. Tente novamente.' });
  }

  if (!features.has(FEATURE_KEYS.AI_CHAT)) {
    return reply.status(402).send({
      message: 'O chat com seus dados está disponível apenas nos planos pagos.',
      featureKey: FEATURE_KEYS.AI_CHAT,
      upgradeHint: 'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
    });
  }

  if (!(await enforceAiConsent(request, reply, userId))) {
    return reply;
  }

  let reservation: QuotaReservation | undefined;
  let lockToken: string | null = null;

  try {
    reservation = await reserveDailyQuota(userId, env.AI_CHAT_DAILY_LIMIT);
    if (!reservation.allowed) {
      return sendChatError(reply, new ChatQuotaExceededError(reservation.retryAfterSeconds));
    }

    lockToken = await acquireTurnLock(userId);
    if (!lockToken) {
      await refundQuota(reservation);
      return sendChatError(reply, new ChatBusyError());
    }
  } catch (err) {
    request.log.error({ err, userId }, 'Chat limits unavailable — blocking AI chat');
    if (reservation) await refundQuota(reservation).catch(() => undefined);
    return reply.status(503).send({ message: 'O assistente está indisponível no momento. Tente novamente em instantes.' });
  }

  try {
    const result = await chatService.runTurn({ userId, conversationId, content, scope, features });
    return reply.status(200).send(result);
  } catch (err) {
    // Pergunta nao atendida por culpa do servico (ou do pedido) nao gasta a cota do usuario, mas so
    // enquanto a IA nao foi chamada: depois de uma resposta da IA o custo ja foi gasto (IA-01).
    if (!wasAiConsumed(err)) {
      await refundQuota(reservation).catch(() => undefined);
    }

    if (err instanceof ChatError) {
      return sendChatError(reply, err);
    }

    request.log.error({ err, userId }, 'Chat turn failed unexpectedly');
    return reply.status(500).send({ message: 'Erro ao processar a pergunta.' });
  } finally {
    await releaseTurnLock(userId, lockToken).catch(() => undefined);
  }
}

export async function listConversationsHandler(request: FastifyRequest, reply: FastifyReply) {
  const conversations = await chatRepository.listConversations(userIdOf(request));
  return reply.status(200).send({ conversations });
}

export async function listMessagesHandler(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const userId = userIdOf(request);
  const { id } = request.params;

  if (!(await chatRepository.findConversation(userId, id))) {
    return sendChatError(reply, new ConversationNotFoundError());
  }

  const messages = await chatRepository.listMessages(userId, id);
  return reply.status(200).send({ messages });
}

export async function deleteConversationHandler(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const deleted = await chatRepository.deleteConversation(userIdOf(request), request.params.id);
  return deleted === 0 ? sendChatError(reply, new ConversationNotFoundError()) : reply.status(204).send();
}

export async function deleteAllConversationsHandler(request: FastifyRequest, reply: FastifyReply) {
  const deleted = await chatRepository.deleteAll(userIdOf(request));
  return reply.status(200).send({ deleted });
}
