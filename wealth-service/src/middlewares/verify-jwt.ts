import type { FastifyReply, FastifyRequest } from 'fastify';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();

    const decoded = request.user as { id?: string; sub?: string };
    request.user = {
      sub: decoded.id ?? decoded.sub ?? '',
      token: request.headers.authorization?.split(' ')[1] ?? '',
    };
  } catch (error) {
    request.log.warn(
      {
        error: error instanceof Error ? error.message : String(error),
        method: request.method,
        url: request.url,
      },
      'JWT verification failed',
    );

    return reply.status(401).send({ message: 'Unauthorized. Invalid or missing token.' });
  }
}
