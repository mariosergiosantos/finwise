import crypto from 'crypto';
import { env } from '../config/env';
import { redis } from './redis';

/**
 * Codigo de recuperacao de senha (6 digitos) guardado no Redis.
 *
 * Chaves (sempre por e-mail normalizado, exista a conta ou nao — assim nenhuma
 * resposta revela se o e-mail esta cadastrado):
 * - `pwd_reset:{email}`          -> JSON { subjectId, codeHash }, TTL 30 min.
 * - `pwd_reset_attempts:{email}` -> tentativas erradas do codigo atual, TTL 30 min.
 * - `pwd_reset_cooldown:{email}` -> trava de 60 s entre envios.
 * - `pwd_reset_count:{email}`    -> envios na janela de 1 h (maximo 5).
 *
 * Apenas o hash SHA-256 do codigo e guardado aqui. Ao contrario de login-lockout.ts,
 * este modulo e fail-closed: se o Redis falhar o fluxo devolve `unavailable` (503),
 * porque sem o codigo gravado a recuperacao nao funciona.
 */
export const RESET_CODE_TTL_SECONDS = 30 * 60;
export const RESET_CODE_MAX_ATTEMPTS = 5;
export const RESET_RESEND_COOLDOWN_SECONDS = 60;
export const RESET_MAX_SENDS_PER_WINDOW = 5;
export const RESET_SEND_WINDOW_SECONDS = 60 * 60;

const PREFIX = 'pwd_reset';

export type ReserveSendResult =
  | { ok: true }
  | { limited: true; reason: 'cooldown' | 'hourly_limit'; retryAfter: number }
  | { unavailable: true };

export type ConsumeCodeResult = { subjectId: string } | { invalid: true } | { unavailable: true };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const resetCodeKeys = {
  code: (email: string) => `${PREFIX}:${normalizeEmail(email)}`,
  attempts: (email: string) => `${PREFIX}_attempts:${normalizeEmail(email)}`,
  cooldown: (email: string) => `${PREFIX}_cooldown:${normalizeEmail(email)}`,
  count: (email: string) => `${PREFIX}_count:${normalizeEmail(email)}`,
};

function hashCode(email: string, code: string): string {
  return crypto.createHash('sha256').update(`${normalizeEmail(email)}:${code}`).digest('hex');
}

function warn(message: string, error: unknown): void {
  if (env.NODE_ENV !== 'test') {
    try {
      // require tardio: mesmo motivo documentado em ./redis.ts e ./login-lockout.ts.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getLogger } = require('./logger-instance');
      getLogger().warn({ error: error instanceof Error ? error.message : String(error) }, message);
    } catch {
      // Logger pode nao estar inicializado durante o bootstrap.
    }
  }
}

/**
 * Aplica os limites de envio (60 s entre envios e 5 por hora) e, se liberado,
 * reserva o envio. Deve ser chamado antes de buscar o usuario.
 */
export async function reserveResetCodeSend(email: string): Promise<ReserveSendResult> {
  try {
    const countKey = resetCodeKeys.count(email);
    const sent = Number(await redis.get(countKey)) || 0;

    if (sent >= RESET_MAX_SENDS_PER_WINDOW) {
      let ttl = await redis.ttl(countKey);
      if (ttl < 0) {
        await redis.expire(countKey, RESET_SEND_WINDOW_SECONDS);
        ttl = RESET_SEND_WINDOW_SECONDS;
      }
      return { limited: true, reason: 'hourly_limit', retryAfter: ttl };
    }

    // SET NX serializa envios concorrentes: so um pedido por janela de 60 s passa.
    const cooldownKey = resetCodeKeys.cooldown(email);
    const reserved = await redis.set(cooldownKey, '1', 'EX', RESET_RESEND_COOLDOWN_SECONDS, 'NX');
    if (reserved === null) {
      const ttl = await redis.ttl(cooldownKey);
      return { limited: true, reason: 'cooldown', retryAfter: ttl > 0 ? ttl : RESET_RESEND_COOLDOWN_SECONDS };
    }

    const count = await redis.incr(countKey);
    if (count === 1) {
      await redis.expire(countKey, RESET_SEND_WINDOW_SECONDS);
    }

    return { ok: true };
  } catch (error) {
    warn('Falha ao aplicar limites de envio do codigo de recuperacao no Redis', error);
    return { unavailable: true };
  }
}

/** Gera e grava um novo codigo, invalidando o anterior. */
export async function storeResetCode(
  email: string,
  subjectId: string,
): Promise<{ code: string } | { unavailable: true }> {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');

  try {
    await redis.set(
      resetCodeKeys.code(email),
      JSON.stringify({ subjectId, codeHash: hashCode(email, code) }),
      'EX',
      RESET_CODE_TTL_SECONDS,
    );
    await redis.del(resetCodeKeys.attempts(email));
    return { code };
  } catch (error) {
    warn('Falha ao gravar codigo de recuperacao no Redis', error);
    return { unavailable: true };
  }
}

/**
 * Valida e consome o codigo (uso unico). Apos RESET_CODE_MAX_ATTEMPTS erros o
 * codigo e descartado e um novo precisa ser pedido.
 */
export async function consumeResetCode(email: string, code: string): Promise<ConsumeCodeResult> {
  try {
    const codeKey = resetCodeKeys.code(email);
    const raw = await redis.get(codeKey);
    if (!raw) return { invalid: true };

    const stored = JSON.parse(raw) as { subjectId: string; codeHash: string };
    const expected = Buffer.from(stored.codeHash, 'hex');
    const received = Buffer.from(hashCode(email, code), 'hex');
    const matches = expected.length === received.length && crypto.timingSafeEqual(expected, received);

    const attemptsKey = resetCodeKeys.attempts(email);

    if (!matches) {
      const attempts = await redis.incr(attemptsKey);
      if (attempts === 1) {
        await redis.expire(attemptsKey, RESET_CODE_TTL_SECONDS);
      }
      if (attempts >= RESET_CODE_MAX_ATTEMPTS) {
        await redis.del(codeKey, attemptsKey);
      }
      return { invalid: true };
    }

    // Uso unico: so quem efetivamente apagar a chave segue com a troca.
    const deleted = await redis.del(codeKey);
    if (deleted !== 1) return { invalid: true };
    await redis.del(attemptsKey);

    return { subjectId: stored.subjectId };
  } catch (error) {
    warn('Falha ao validar codigo de recuperacao no Redis', error);
    return { unavailable: true };
  }
}
