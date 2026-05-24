import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env';

/**
 * Middleware para autenticação de chamadas service-to-service.
 * Verifica o header x-service-token contra SERVICE_TOKEN configurado.
 */
export async function verifyServiceToken(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers['x-service-token'];
  const token = Array.isArray(header) ? header[0] : header;

  if (token !== env.SERVICE_TOKEN) {
    request.log.warn({ method: request.method, url: request.url }, 'Invalid service token');
    return reply.status(401).send({ message: 'Unauthorized service request.' });
  }
}
