import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyInternalToken } from '../lib/internal-jwt';

/**
 * Middleware para autenticacao de chamadas service-to-service.
 * Verifica o header x-service-token: deve ser um JWT interno assinado com a chave
 * privada Ed25519 do `iss` reivindicado (achado I5), com `aud` igual a este servico e
 * nao expirado.
 */
export async function verifyServiceToken(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers['x-service-token'];
  const token = Array.isArray(header) ? header[0] : header;
  const payload = token ? verifyInternalToken(token) : null;

  if (!payload) {
    request.log.warn({ method: request.method, url: request.url }, 'Invalid service token');
    return reply.status(401).send({ message: 'Unauthorized service request.' });
  }

  request.internalCaller = payload.iss;
}
