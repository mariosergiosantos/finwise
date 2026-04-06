import { FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../lib/supabase';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    request.log.warn(
      { method: request.method, url: request.url, hasAuthHeader: !!authHeader },
      'JWT verification failed: Missing or invalid Authorization header'
    );
    return reply.status(401).send({ message: 'Unauthorized. Missing or invalid token.' });
  }

  const token = authHeader.split(' ')[1];

  if (!token || token.length === 0) {
    request.log.warn('JWT verification failed: Empty token');
    return reply.status(401).send({ message: 'Unauthorized. Empty token.' });
  }

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error) {
      request.log.warn(
        { error: error.message, code: error.code, method: request.method, url: request.url },
        'JWT verification failed: Invalid token'
      );
      return reply.status(401).send({
        message: 'Unauthorized. Invalid token.',
        error: error.message
      });
    }

    if (!user) {
      request.log.warn({ token: token.substring(0, 20) + '...' }, 'JWT verification failed: User not found');
      return reply.status(401).send({ message: 'Unauthorized. User not found.' });
    }

    // Define o usuário no request para uso posterior nos controllers
    request.user = {
      sub: user.id,
      token: token
    };

    request.log.debug({ userId: user.id, method: request.method, url: request.url }, 'JWT verified successfully');
  } catch (err) {
    request.log.error(
      { error: err instanceof Error ? err.message : String(err), method: request.method, url: request.url },
      'JWT verification failed: Unexpected error'
    );
    return reply.status(401).send({ message: 'Unauthorized. Request error.' });
  }
}
