import { FastifyReply, FastifyRequest } from 'fastify';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    // After jwtVerify, request.user contains the decoded payload.
    // Ensure the payload matches the old structure `{ sub: string, token: string }` if needed by controllers.
    const decoded = request.user as any;
    
    // We recreate the object so that existing controllers don't break. They expect `request.user.sub` to have the ID.
    request.user = {
      sub: decoded.id || decoded.sub,
      token: request.headers.authorization?.split(' ')[1] || ''
    };

    request.log.debug({ userId: (request.user as any).sub, method: request.method, url: request.url }, 'JWT verified successfully');
  } catch (err) {
    request.log.warn(
      { error: err instanceof Error ? err.message : String(err), method: request.method, url: request.url },
      'JWT verification failed'
    );
    return reply.status(401).send({ message: 'Unauthorized. Invalid or missing token.' });
  }
}
