import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyInternalToken } from '../lib/internal-jwt';

/** Exige JWT interno valido e restrito aos servicos informados (`iss`). */
export function verifyServiceToken(allowedIssuers: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const header = request.headers['x-service-token'];
    const token = Array.isArray(header) ? header[0] : header;
    const payload = token ? verifyInternalToken(token) : null;

    if (!payload) {
      request.log.warn({ method: request.method, url: request.url }, 'Invalid service token');
      return reply.status(401).send({ message: 'Unauthorized' });
    }

    if (!allowedIssuers.includes(payload.iss)) {
      request.log.warn({ issuer: payload.iss, url: request.url }, 'Internal issuer not allowed');
      return reply.status(403).send({ message: 'Forbidden' });
    }
  };
}
