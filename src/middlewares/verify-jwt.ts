import { FastifyReply, FastifyRequest } from 'fastify';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    const decoded = request.user as any;

    request.user = {
      sub: decoded.id || decoded.sub,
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
