import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import type { FastifyReply, FastifyRequest } from 'fastify';
import bcrypt from 'bcrypt';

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

    const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
    if (existingUser) {
      return reply.status(400).send({ message: 'User already exists.' });
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    const user = await prisma.user.create({
      data: {
        email: data.email,
        password: hashedPassword,
        profile: {
          create: {
            displayName: data.email.split('@')[0],
          }
        }
      }
    });

    request.log.info({ userId: user.id, email: data.email }, 'User registered successfully');
    
    // Auto login
    const token = await reply.jwtSign({ sub: user.id, email: user.email });
    
    return reply.status(201).send({ 
      userId: user.id, 
      token,
      message: 'Registration successful'
    });
  }

  static async login(
    request: FastifyRequest<{ Body: z.infer<typeof loginSchema> }>,
    reply: FastifyReply
  ) {
    const { email, password } = loginSchema.parse(request.body);

    request.log.debug({ email }, 'Login attempt');

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      request.log.warn({ email }, 'Login failed: Invalid credentials');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      request.log.warn({ email }, 'Login failed: Invalid credentials');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    request.log.info({ userId: user.id, email }, 'User authenticated successfully');
    
    const token = await reply.jwtSign({ sub: user.id, email: user.email });
    
    return reply.status(200).send({ 
      token,
      refreshToken: null // Optional if refresh token is implemented
    });
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, createdAt: true, profile: true }
    });

    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(user);
  }
}
