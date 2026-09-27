import { env } from '../config/env';
import { redis } from './redis';

/**
 * Achado 7 do pentest 2026-09-26 (extensão, fase 4c): soft-delete em auth-service
 * (`DELETE /me`) não revogava o access token, que continuava válido até expirar
 * (15 min). auth-service grava `revoked_user:{userId}` no Redis compartilhado com
 * TTL igual ao tempo de vida do access token; este serviço consulta a mesma
 * chave em `app.authenticate` (src/app.ts) antes de aceitar a requisição. Mesma
 * chave e mesmo mecanismo já usados em core-finance-service, wealth-service e
 * ai-service.
 */
export function revokedUserKey(userId: string): string {
  return `revoked_user:${userId}`;
}

/**
 * Falha aberta quando o Redis está indisponível: esta checagem é uma camada
 * extra sobre a expiração curta do JWT (15 min), não o único controle de
 * acesso. Ver os demais serviços para o registro completo da decisão.
 */
export async function isUserRevoked(userId: string): Promise<boolean> {
  try {
    const value = await redis.get(revokedUserKey(userId));
    return value !== null;
  } catch (error) {
    if (env.NODE_ENV !== 'test') {
      console.warn('[token-revocation] Redis indisponivel, seguindo sem bloquear (fail-open):', (error as Error).message);
    }
    return false;
  }
}
