import { env } from '../config/env';
import { redis } from './redis';

/**
 * Achado 13 (parte 2) do pentest 2026-09-26: o rate limit de /auth/login e por IP
 * (config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } em auth.routes.ts),
 * sem nenhum contador por conta. Um invasor distribuido (varios IPs) pode tentar
 * senhas ilimitadas contra o MESMO e-mail sem jamais disparar o 429 por IP. Este
 * modulo grava um contador `login_fail:{email}` no Redis compartilhado (mesma
 * instancia usada por token-revocation.ts) e, ao atingir o limiar, uma trava
 * `login_lock:{email}` com duracao progressiva — independente do IP de origem.
 *
 * Limiares (documentados no plano de correcao, fase 5):
 * - LOGIN_LOCKOUT_THRESHOLD: 5 falhas consecutivas disparam a trava.
 * - LOGIN_LOCKOUT_WINDOW_SECONDS: 15 min — janela em que as falhas se acumulam;
 *   se o atacante parar de tentar, o contador expira sozinho.
 * - LOGIN_LOCKOUT_BASE_SECONDS: 1 min — duracao da primeira trava.
 * - A cada novo bloco de LOGIN_LOCKOUT_THRESHOLD falhas (5, 10, 15, ...), a
 *   duracao da trava dobra, ate o teto de LOGIN_LOCKOUT_MAX_SECONDS (30 min).
 *
 * Fail-open: uma falha ao falar com o Redis nunca bloqueia nem libera login
 * incondicionalmente por conta propria — apenas deixa de aplicar a trava por
 * conta (o rate limit por IP continua valendo). Mesmo trade-off de
 * token-revocation.ts: disponibilidade antes de uma defesa em profundidade.
 *
 * Trade-off aceito (Ruling P11, rodada 1 da Fase 5): uma trava por conta e, por
 * natureza, um vetor de negacao de servico — quem conhece (ou adivinha) um
 * e-mail pode manter a conta travada repetindo senhas erradas. Mitigado por:
 * teto de 30 min (LOGIN_LOCKOUT_MAX_SECONDS, nunca bloqueio permanente); o
 * rate limit por IP continua ativo em paralelo; e nenhuma resposta (400 de
 * credencial invalida vs. 429 de trava) revela se a conta existe — o
 * controller chama `registerLoginFailure` tanto para e-mail inexistente
 * quanto para senha errada de conta real. Mitigacao futura (backlog, fora
 * desta fase): notificar o dono da conta por e-mail quando a trava disparar,
 * e CAPTCHA apos N falhas.
 */
export const LOGIN_LOCKOUT_THRESHOLD = 5;
export const LOGIN_LOCKOUT_WINDOW_SECONDS = 15 * 60;
export const LOGIN_LOCKOUT_BASE_SECONDS = 60;
export const LOGIN_LOCKOUT_MAX_SECONDS = 30 * 60;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function loginFailKey(email: string): string {
  return `login_fail:${normalizeEmail(email)}`;
}

export function loginLockKey(email: string): string {
  return `login_lock:${normalizeEmail(email)}`;
}

function warn(message: string, error: unknown): void {
  if (env.NODE_ENV !== 'test') {
    try {
      // require tardio: mesmo motivo documentado em ./redis.ts e ./token-revocation.ts.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getLogger } = require('./logger-instance');
      getLogger().warn({ error: error instanceof Error ? error.message : String(error) }, message);
    } catch {
      // Logger pode nao estar inicializado durante o bootstrap.
    }
  }
}

/**
 * Registra uma tentativa de login mal-sucedida. Nunca lanca: o pior cenario de
 * uma falha no Redis e o mesmo de antes desta correcao (sem trava por conta).
 */
export async function registerLoginFailure(email: string): Promise<void> {
  try {
    const key = loginFailKey(email);
    const count = await redis.incr(key);

    if (count === 1) {
      await redis.expire(key, LOGIN_LOCKOUT_WINDOW_SECONDS);
    }

    if (count % LOGIN_LOCKOUT_THRESHOLD === 0) {
      const tier = count / LOGIN_LOCKOUT_THRESHOLD;
      const durationSeconds = Math.min(
        LOGIN_LOCKOUT_BASE_SECONDS * 2 ** (tier - 1),
        LOGIN_LOCKOUT_MAX_SECONDS,
      );
      await redis.set(loginLockKey(email), '1', 'EX', durationSeconds);
    }
  } catch (error) {
    warn('Falha ao registrar tentativa de login invalida no Redis (trava por conta desativada nesta falha)', error);
  }
}

/**
 * Retorna os segundos restantes de trava, ou null se a conta nao esta travada
 * (inclusive quando o Redis esta indisponivel — fail-open).
 */
export async function isLoginLocked(email: string): Promise<number | null> {
  try {
    const ttl = await redis.ttl(loginLockKey(email));
    return ttl > 0 ? ttl : null;
  } catch (error) {
    warn('Falha ao consultar trava de login no Redis (assumindo conta destravada)', error);
    return null;
  }
}

/** Limpa contador e trava apos um login bem-sucedido. Nunca lanca. */
export async function clearLoginFailures(email: string): Promise<void> {
  try {
    await redis.del(loginFailKey(email), loginLockKey(email));
  } catch (error) {
    warn('Falha ao limpar contador de login no Redis', error);
  }
}
