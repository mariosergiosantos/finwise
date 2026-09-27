import { env } from '../config/env';
import { redis } from './redis';
import { createServiceLogger } from './logger-instance';

/**
 * Achado 7 do pentest 2026-09-26: soft-delete em auth-service (`DELETE /me`)
 * nao revogava o access token, que continuava valido ate expirar (15 min).
 * auth-service grava `revoked_user:{userId}` no Redis compartilhado com TTL
 * igual ao tempo de vida do access token; este servico consulta a mesma
 * chave em `verifyJWT` antes de aceitar a requisicao.
 */
export function revokedUserKey(userId: string): string {
  return `revoked_user:${userId}`;
}

/**
 * Falha aberta quando o Redis esta indisponivel: esta checagem e uma camada
 * extra sobre a expiracao curta do JWT (15 min), nao o unico controle de
 * acesso. Tornar o Redis um dependente rigido do caminho de autenticacao
 * trocaria uma janela de ate 15 min de acesso pos-exclusao (achado 7, ja
 * aceito como risco Alto porem limitado) por uma indisponibilidade total do
 * servico sempre que o Redis cair. Ver fase-4b-report.md para o registro
 * completo da decisao.
 */
export async function isUserRevoked(userId: string): Promise<boolean> {
  try {
    const value = await redis.get(revokedUserKey(userId));
    return value !== null;
  } catch (error) {
    if (env.NODE_ENV !== 'test') {
      createServiceLogger('token-revocation').warn(
        { err: error },
        'Redis indisponivel ao checar revogacao, seguindo sem bloquear (fail-open)',
      );
    }
    return false;
  }
}
