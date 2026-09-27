import { env } from '../config/env';
import { redis } from './redis';

/**
 * Achado 13 (parte 2) do pentest 2026-09-26: o rate limit de /admin/auth/login e
 * por IP (config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } em
 * admin-auth.routes.ts), sem nenhum contador por conta. Este modulo espelha
 * auth-service/src/lib/login-lockout.ts: grava um contador
 * `admin_login_fail:{email}` no Redis (mesma instancia compartilhada entre os
 * servicos) e, ao atingir o limiar, uma trava `admin_login_lock:{email}` com
 * duracao progressiva — independente do IP de origem.
 *
 * Prefixo `admin_` (em vez de reusar `login_fail:`/`login_lock:` do
 * auth-service): o Redis e compartilhado entre servicos por design
 * (REDIS_URL identico em todos os composes); sem o prefixo, um e-mail de admin
 * igual a um e-mail de usuario final colidiria entre as duas travas.
 *
 * Limiares identicos aos do auth-service (ver o modulo la para a explicacao
 * completa dos numeros): 5 falhas travam por 1 min, dobrando a cada novo
 * bloco de 5 falhas ate o teto de 30 min. Fail-open: uma falha no Redis nunca
 * bloqueia nem libera login incondicionalmente — so deixa de aplicar a trava
 * por conta.
 *
 * Trade-off aceito (Ruling P11, rodada 1 da Fase 5): uma trava por conta e, por
 * natureza, um vetor de negacao de servico — quem conhece (ou adivinha) um
 * e-mail de admin pode manter a conta travada repetindo senhas erradas.
 * Mitigado por: teto de 30 min (ADMIN_LOGIN_LOCKOUT_MAX_SECONDS, nunca
 * bloqueio permanente); o rate limit por IP continua ativo em paralelo; e
 * nenhuma resposta (401 de credencial invalida vs. 429 de trava) revela se a
 * conta existe — `AdminAuthController.login` registra a falha tanto para
 * e-mail inexistente/inativo quanto para senha errada de conta real (nunca
 * para erro de infra pos-autenticacao, ver InvalidAdminCredentialsError em
 * admin-auth.service.ts). Mitigacao futura (backlog, fora desta fase):
 * notificar o dono da conta por e-mail quando a trava disparar, e CAPTCHA
 * apos N falhas.
 */
export const ADMIN_LOGIN_LOCKOUT_THRESHOLD = 5;
export const ADMIN_LOGIN_LOCKOUT_WINDOW_SECONDS = 15 * 60;
export const ADMIN_LOGIN_LOCKOUT_BASE_SECONDS = 60;
export const ADMIN_LOGIN_LOCKOUT_MAX_SECONDS = 30 * 60;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function adminLoginFailKey(email: string): string {
  return `admin_login_fail:${normalizeEmail(email)}`;
}

export function adminLoginLockKey(email: string): string {
  return `admin_login_lock:${normalizeEmail(email)}`;
}

function warn(message: string, error: unknown): void {
  if (env.NODE_ENV !== 'test') {
    console.error(`[login-lockout] ${message}:`, error instanceof Error ? error.message : String(error));
  }
}

/** Registra uma tentativa de login mal-sucedida. Nunca lanca (fail-open). */
export async function registerAdminLoginFailure(email: string): Promise<void> {
  try {
    const key = adminLoginFailKey(email);
    const count = await redis.incr(key);

    if (count === 1) {
      await redis.expire(key, ADMIN_LOGIN_LOCKOUT_WINDOW_SECONDS);
    }

    if (count % ADMIN_LOGIN_LOCKOUT_THRESHOLD === 0) {
      const tier = count / ADMIN_LOGIN_LOCKOUT_THRESHOLD;
      const durationSeconds = Math.min(
        ADMIN_LOGIN_LOCKOUT_BASE_SECONDS * 2 ** (tier - 1),
        ADMIN_LOGIN_LOCKOUT_MAX_SECONDS,
      );
      await redis.set(adminLoginLockKey(email), '1', 'EX', durationSeconds);
    }
  } catch (error) {
    warn('Falha ao registrar tentativa de login invalida no Redis (trava por conta desativada nesta falha)', error);
  }
}

/**
 * Retorna os segundos restantes de trava, ou null se a conta nao esta travada
 * (inclusive quando o Redis esta indisponivel — fail-open).
 */
export async function isAdminLoginLocked(email: string): Promise<number | null> {
  try {
    const ttl = await redis.ttl(adminLoginLockKey(email));
    return ttl > 0 ? ttl : null;
  } catch (error) {
    warn('Falha ao consultar trava de login no Redis (assumindo conta destravada)', error);
    return null;
  }
}

/** Limpa contador e trava apos um login bem-sucedido. Nunca lanca. */
export async function clearAdminLoginFailures(email: string): Promise<void> {
  try {
    await redis.del(adminLoginFailKey(email), adminLoginLockKey(email));
  } catch (error) {
    warn('Falha ao limpar contador de login no Redis', error);
  }
}
