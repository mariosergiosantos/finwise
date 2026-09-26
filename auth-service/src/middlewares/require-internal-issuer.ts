import { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Restringe uma rota interna a um conjunto de servicos emissores permitidos (`iss` do
 * JWT interno). Deve ser encadeado APOS `verifyServiceToken` (que popula
 * `request.internalCaller`). Usado nas rotas administrativas mais sensiveis, onde o
 * `verifyServiceToken` sozinho (que aceita qualquer emissor valido) nao e suficiente.
 */
export function requireInternalIssuer(allowedIssuers: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const issuer = request.internalCaller;

    if (!issuer || !allowedIssuers.includes(issuer)) {
      request.log.warn(
        { method: request.method, url: request.url, issuer: issuer ?? null },
        'Internal caller not authorized for this route',
      );
      return reply.status(403).send({ message: 'Forbidden: caller not authorized for this internal route.' });
    }
  };
}
