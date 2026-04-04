import { z } from 'zod';
import * as argon2 from 'argon2';
import { supabase } from '../../lib/supabase';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  currency: z.string().default('BRL'),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

export class AuthController {
  static async register(request: FastifyRequest, reply: FastifyReply) {
    const data = registerSchema.parse(request.body);

    // Verifica se já existe
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('email', data.email)
      .maybeSingle();

    if (existing) {
      return reply.status(409).send({ message: 'User already exists.' });
    }

    const password_hash = await argon2.hash(data.password);

    const { data: user, error } = await supabase
      .from('users')
      .insert({ email: data.email, password_hash, currency: data.currency })
      .select('id')
      .single();

    if (error) throw error;

    const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
    return reply.status(201).send({ userId: user.id, token });
  }

  static async login(request: FastifyRequest, reply: FastifyReply) {
    const { email, password } = loginSchema.parse(request.body);

    const { data: user } = await supabase
      .from('users')
      .select('id, password_hash')
      .eq('email', email)
      .maybeSingle();

    if (!user) {
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
    return reply.status(200).send({ token });
  }
}
