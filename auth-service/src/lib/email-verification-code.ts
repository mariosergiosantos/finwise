import crypto from 'crypto';
import { redis } from './redis';
import { createServiceLogger } from './logger-instance';

/**
 * Codigo de confirmacao de e-mail (6 digitos) guardado no Redis, por usuario autenticado.
 *
 * Chaves (por `userId`):
 * - `email_verify:{userId}`          -> JSON { email, codeHash }, TTL 30 min. O e-mail vai junto
 *                                       para que um codigo emitido para outro endereco nao valha.
 * - `email_verify_attempts:{userId}` -> tentativas erradas do codigo atual.
 * - `email_verify_cooldown:{userId}` -> trava de 60 s entre envios.
 * - `email_verify_count:{userId}`     -> envios na janela de 1 h (maximo 5).
 *
 * Apenas o hash SHA-256 do codigo e guardado. Fail-closed como password-reset-code.ts: se o Redis
 * falhar o fluxo devolve `unavailable` (503). A diferenca para a recuperacao de senha e que aqui
 * a pessoa ja esta autenticada, entao nao ha o cuidado de nao revelar se a conta existe.
 */
export const VERIFY_CODE_TTL_SECONDS = 30 * 60;
export const VERIFY_CODE_MAX_ATTEMPTS = 5;
export const VERIFY_RESEND_COOLDOWN_SECONDS = 60;
export const VERIFY_MAX_SENDS_PER_WINDOW = 5;
export const VERIFY_SEND_WINDOW_SECONDS = 60 * 60;

export type ReserveVerifySendResult =
  | { ok: true }
  | { limited: true; reason: 'cooldown' | 'hourly_limit'; retryAfter: number }
  | { unavailable: true };

export type ConsumeVerifyCodeResult = { ok: true } | { invalid: true } | { unavailable: true };

const log = createServiceLogger('EmailVerification');

export const verifyCodeKeys = {
  code: (userId: string) => `email_verify:${userId}`,
  attempts: (userId: string) => `email_verify_attempts:${userId}`,
  cooldown: (userId: string) => `email_verify_cooldown:${userId}`,
  count: (userId: string) => `email_verify_count:${userId}`,
};

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashCode(userId: string, email: string, code: string): string {
  return crypto.createHash('sha256').update(`${userId}:${normalizeEmail(email)}:${code}`).digest('hex');
}

/** Aplica os limites de envio (60 s entre envios e 5 por hora) e, se liberado, reserva o envio. */
export async function reserveVerifyCodeSend(userId: string): Promise<ReserveVerifySendResult> {
  try {
    const countKey = verifyCodeKeys.count(userId);
    const sent = Number(await redis.get(countKey)) || 0;

    if (sent >= VERIFY_MAX_SENDS_PER_WINDOW) {
      let ttl = await redis.ttl(countKey);
      if (ttl < 0) {
        await redis.expire(countKey, VERIFY_SEND_WINDOW_SECONDS);
        ttl = VERIFY_SEND_WINDOW_SECONDS;
      }
      return { limited: true, reason: 'hourly_limit', retryAfter: ttl };
    }

    // SET NX serializa envios concorrentes: so um pedido por janela de 60 s passa.
    const cooldownKey = verifyCodeKeys.cooldown(userId);
    const reserved = await redis.set(cooldownKey, '1', 'EX', VERIFY_RESEND_COOLDOWN_SECONDS, 'NX');
    if (reserved === null) {
      const ttl = await redis.ttl(cooldownKey);
      return { limited: true, reason: 'cooldown', retryAfter: ttl > 0 ? ttl : VERIFY_RESEND_COOLDOWN_SECONDS };
    }

    const count = await redis.incr(countKey);
    if (count === 1) {
      await redis.expire(countKey, VERIFY_SEND_WINDOW_SECONDS);
    }

    return { ok: true };
  } catch (error) {
    log.warn({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao aplicar limites de envio do codigo de confirmacao');
    return { unavailable: true };
  }
}

/** Gera e grava um novo codigo para o e-mail, invalidando o anterior. */
export async function storeVerifyCode(
  userId: string,
  email: string,
): Promise<{ code: string } | { unavailable: true }> {
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');

  try {
    await redis.set(
      verifyCodeKeys.code(userId),
      JSON.stringify({ email: normalizeEmail(email), codeHash: hashCode(userId, email, code) }),
      'EX',
      VERIFY_CODE_TTL_SECONDS,
    );
    await redis.del(verifyCodeKeys.attempts(userId));
    return { code };
  } catch (error) {
    log.warn({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao gravar codigo de confirmacao');
    return { unavailable: true };
  }
}

/**
 * Valida e consome o codigo (uso unico). Apos VERIFY_CODE_MAX_ATTEMPTS erros o codigo e
 * descartado e um novo precisa ser pedido.
 */
export async function consumeVerifyCode(
  userId: string,
  currentEmail: string,
  code: string,
): Promise<ConsumeVerifyCodeResult> {
  try {
    const codeKey = verifyCodeKeys.code(userId);
    const raw = await redis.get(codeKey);
    if (!raw) return { invalid: true };

    const stored = JSON.parse(raw) as { email: string; codeHash: string };
    const expected = Buffer.from(stored.codeHash, 'hex');
    const received = Buffer.from(hashCode(userId, currentEmail, code), 'hex');
    const matches =
      stored.email === normalizeEmail(currentEmail) &&
      expected.length === received.length &&
      crypto.timingSafeEqual(expected, received);

    const attemptsKey = verifyCodeKeys.attempts(userId);

    if (!matches) {
      const attempts = await redis.incr(attemptsKey);
      if (attempts === 1) {
        await redis.expire(attemptsKey, VERIFY_CODE_TTL_SECONDS);
      }
      if (attempts >= VERIFY_CODE_MAX_ATTEMPTS) {
        await redis.del(codeKey, attemptsKey);
      }
      return { invalid: true };
    }

    // Uso unico: so quem efetivamente apagar a chave conclui a confirmacao.
    const deleted = await redis.del(codeKey);
    if (deleted !== 1) return { invalid: true };
    await redis.del(attemptsKey);

    return { ok: true };
  } catch (error) {
    log.warn({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao validar codigo de confirmacao');
    return { unavailable: true };
  }
}
