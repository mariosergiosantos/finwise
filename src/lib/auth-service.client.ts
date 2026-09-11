import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

export type ConsentSnapshot = {
  cookiesFunctional: boolean;
  cookiesAnalytics: boolean;
  marketingEmails: boolean;
  aiProcessing: boolean;
  updatedAt: string;
};

/**
 * Consulta o consentimento do usuário para processamento por IA.
 * Endpoint: GET /internal/users/:id/consent (auth-service)
 * Retorna null se o usuário não for encontrado.
 */
export async function getInternalUserConsent(userId: string): Promise<ConsentSnapshot | null> {
  const url = new URL(`/internal/users/${userId}/consent`, env.AUTH_SERVICE_URL);

  const response = await fetch(url, {
    headers: {
      'x-service-token': signInternalToken('auth-service'),
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Auth service consent lookup failed with status ${response.status}`);
  }

  const payload = await response.json() as {
    userId: string;
    consents: ConsentSnapshot;
  };

  return payload.consents;
}
