import { z } from 'zod';
import * as argon2 from 'argon2';
import { supabase } from '../../lib/supabase';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const registerSchema = z.object({
  email: z.string().email().describe('Endereço de e-mail válido'),
  password: z.string().min(6).describe('Senha com no mínimo 6 caracteres'),
  currency: z.string().default('BRL').describe('Moeda padrão do usuário (ex: BRL, USD)'),
});

export const loginSchema = z.object({
  email: z.string().email().describe('E-mail do usuário'),
  password: z.string().describe('Senha do usuário'),
});

export class AuthController {
  static async register(
    request: FastifyRequest<{ Body: z.infer<typeof registerSchema> }>,
    reply: FastifyReply
  ) {
    const data = registerSchema.parse(request.body);

    request.log.debug({ email: data.email }, 'Registration attempt');

    // Verifica se já existe
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('email', data.email)
      .maybeSingle();

    if (existing) {
      request.log.warn({ email: data.email }, 'Registration failed: user already exists');
      return reply.status(409).send({ message: 'User already exists.' });
    }

    const password_hash = await argon2.hash(data.password);

    const { data: user, error } = await supabase
      .from('users')
      .insert({ email: data.email, password_hash, currency: data.currency })
      .select('id')
      .single();

    if (error) {
      request.log.error({ email: data.email, error: error.message }, 'Registration failed: database error');
      throw error;
    }

    request.log.info({ userId: user.id, email: data.email }, 'User registered successfully');
    const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
    return reply.status(201).send({ userId: user.id, token });
  }

  static async login(
    request: FastifyRequest<{ Body: z.infer<typeof loginSchema> }>,
    reply: FastifyReply
  ) {
    const { email, password } = loginSchema.parse(request.body);

    request.log.debug({ email }, 'Login attempt');

    const { data: user } = await supabase
      .from('users')
      .select('id, password_hash')
      .eq('email', email)
      .maybeSingle();

    if (!user) {
      request.log.warn({ email }, 'Login failed: user not found');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      request.log.warn({ email, userId: user.id }, 'Login failed: invalid password');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    request.log.info({ userId: user.id, email }, 'User authenticated successfully');
    const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
    return reply.status(200).send({ token });
  }
}
