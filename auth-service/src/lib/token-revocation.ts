import { env } from '../config/env';
import { redis } from './redis';

/**
 * Achado 7 do pentest 2026-09-26: o access token de uma conta soft-deletada
 * (`DELETE /me`) continuava valido ate expirar (15 min) em core-finance-service,
 * wealth-service e ai-service, que so validam assinatura/expiracao do JWT sem
 * consultar o banco. Este servico grava uma marca `revoked_user:{userId}` no
 * Redis compartilhado (mesma instancia usada pelo billing-events.worker) com
 * TTL igual a vida do access token; os outros servicos consultam essa chave
 * no proprio `verifyJWT`.
 *
 * TTL igual ao `expiresIn` do access token (ver `src/app.ts`): depois desse
 * tempo o JWT expira sozinho e a marca deixa de ser necessaria.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export function revokedUserKey(userId: string): string {
  return `revoked_user:${userId}`;
}

/**
 * Nunca lanca: uma falha ao gravar a marca de revogacao nao pode impedir o
 * soft-delete em si (o dado do usuario ja foi marcado como excluido e os
 * refresh tokens ja foram revogados na mesma transacao). O pior cenario e o
 * mesmo de antes desta correcao — o access token permanece valido ate expirar.
 */
export async function revokeUser(userId: string): Promise<void> {
  try {
    await redis.set(revokedUserKey(userId), '1', 'EX', ACCESS_TOKEN_TTL_SECONDS);
  } catch (error) {
    if (env.NODE_ENV !== 'test') {
      try {
        // require tardio: mesmo motivo documentado em ./redis.ts.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getLogger } = require('./logger-instance');
        getLogger().warn(
          { error: error instanceof Error ? error.message : String(error) },
          'Falha ao gravar marca de revogacao no Redis (soft-delete segue sem bloquear o token antigo)',
        );
      } catch {
        // Logger pode nao estar inicializado.
      }
    }
  }
}
