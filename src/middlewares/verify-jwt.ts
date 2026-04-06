import { FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../lib/supabase';

export async function verifyJWT(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return reply.status(401).send({ message: 'Unauthorized. Missing token.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      request.log.warn({ error }, 'JWT verification failed: Invalid token or user not found');
      return reply.status(401).send({ message: 'Unauthorized. Invalid session.' });
    }

    // Define o usuário no request para uso posterior nos controllers
    request.user = {
      sub: user.id,
      token: token
    };
  } catch (err) {
    return reply.status(401).send({ message: 'Unauthorized. Request error.' });
  }
}
