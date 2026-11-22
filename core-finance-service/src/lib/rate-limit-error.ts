import type { FastifyRequest } from 'fastify';

function formatWait(ttlMs: number): string {
  const seconds = Math.max(1, Math.ceil(ttlMs / 1000));
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`;

  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
}

/** 429 do rate limit em portugues (o padrao do plugin e em ingles e chegava assim a tela). */
export function rateLimitErrorResponse(_request: FastifyRequest, context: { ttl: number }) {
  return {
    statusCode: 429,
    error: 'Too Many Requests',
    message: `Muitas requisições em pouco tempo. Tente de novo em ${formatWait(context.ttl)}.`,
  };
}
