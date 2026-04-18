import { z } from 'zod';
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

    request.log.debug({ email: data.email }, 'Registration attempt via Supabase Auth');

    // Tenta registrar no Supabase Auth
    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
    });

    if (signUpError) {
      request.log.warn({ email: data.email, error: signUpError.message }, 'Registration failed: Supabase Auth error');
      return reply.status(signUpError.status || 400).send({ message: signUpError.message });
    }

    if (!authData.user) {
      request.log.error({ email: data.email }, 'Registration failed: No user returned');
      return reply.status(500).send({ message: 'Failed to create user.' });
    }

    // Insere metadados na tabela public.users
    const { error: dbError } = await supabase
      .from('users')
      .insert({ 
        id: authData.user.id, 
        email: data.email, 
        currency: data.currency 
      });

    if (dbError) {
      request.log.error({ email: data.email, error: dbError.message }, 'Registration failed: Database error inserting profile');
      // Nota: O usuário foi criado no Auth, mas falhou no profile. 
      // Em produção, isso deveria ser tratado (ex: deletar usuário auth ou retry).
      throw dbError;
    }

    request.log.info({ userId: authData.user.id, email: data.email }, 'User registered successfully');
    
    // Se o Supabase retornado uma sessão (email confirm off), retorna o token
    const token = authData.session?.access_token;
    
    return reply.status(201).send({ 
      userId: authData.user.id, 
      token,
      message: token ? 'Registered and logged in' : 'Registration successful. Please verify your email.'
    });
  }

  static async login(
    request: FastifyRequest<{ Body: z.infer<typeof loginSchema> }>,
    reply: FastifyReply
  ) {
    const { email, password } = loginSchema.parse(request.body);

    request.log.debug({ email }, 'Login attempt via Supabase Auth');

    const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      request.log.warn({ email, error: signInError.message }, 'Login failed: Invalid credentials');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    if (!authData.session) {
      request.log.warn({ email }, 'Login failed: No session returned');
      return reply.status(401).send({ message: 'Login successful but no session established.' });
    }

    request.log.info({ userId: authData.user.id, email }, 'User authenticated successfully');
    
    return reply.status(200).send({ 
      token: authData.session.access_token,
      refreshToken: authData.session.refresh_token
    });
  }
}

