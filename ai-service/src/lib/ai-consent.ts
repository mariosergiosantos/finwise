import type { FastifyReply, FastifyRequest } from 'fastify';
import { getInternalUserConsent } from './auth-service.client';

// Mesma mensagem e código do core-finance (invoice.controller.ts), que o front já trata.
export const AI_PROCESSING_DISABLED_RESPONSE = {
  message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
  code: 'AI_PROCESSING_DISABLED',
} as const;

export const AI_CONSENT_UNAVAILABLE_RESPONSE = {
  message: 'Não foi possível verificar o consentimento. Tente novamente.',
} as const;

/**
 * Aplica o consentimento `aiProcessing` (LGPD) antes de mandar dados do usuário para a IA.
 * Regras iguais às de categorizeSyncHandler:
 * - consentimento inexistente (null, usuário sem registro) deixa passar;
 * - aiProcessing false responde 403;
 * - falha do auth-service responde 503 (fail-closed).
 * Devolve true quando a requisição pode seguir; caso contrário a resposta já foi enviada.
 */
export async function enforceAiConsent(
  request: Pick<FastifyRequest, 'log'>,
  reply: FastifyReply,
  userId: string,
): Promise<boolean> {
  let consent: Awaited<ReturnType<typeof getInternalUserConsent>>;
  try {
    consent = await getInternalUserConsent(userId);
  } catch (err) {
    request.log.error({ err, userId }, 'Auth service unavailable — blocking AI processing');
    reply.status(503).send(AI_CONSENT_UNAVAILABLE_RESPONSE);
    return false;
  }

  if (consent && !consent.aiProcessing) {
    reply.status(403).send(AI_PROCESSING_DISABLED_RESPONSE);
    return false;
  }

  return true;
}
