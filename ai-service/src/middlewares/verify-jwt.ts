import { FastifyReply, FastifyRequest } from 'fastify';
import { isUserRevoked } from '../lib/token-revocation';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    const decoded = request.user as any;
    const sub = decoded.id || decoded.sub;

    if (await isUserRevoked(sub)) {
      return reply.status(401).send({ message: 'Unauthorized. Invalid or missing token.' });
    }

    request.user = {
      sub,
      token: request.headers.authorization?.split(' ')[1] || '',
      planType: decoded.planType,
    };
  } catch (err) {
    request.log.warn(
      { error: err instanceof Error ? err.message : String(err), method: request.method, url: request.url },
      'JWT verification failed',
    );
    return reply.status(401).send({ message: 'Unauthorized. Invalid or missing token.' });
  }
}
