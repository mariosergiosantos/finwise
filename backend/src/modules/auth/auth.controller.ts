import { z } from 'zod';
import { PlanType } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { authService } from './auth.service';

export const registerSchema = z.object({
  email: z.string().email().describe('Endereço de e-mail válido'),
  password: z.string().min(6).describe('Senha com no mínimo 6 caracteres'),
  currency: z.string().default('BRL').describe('Moeda padrão do usuário (ex: BRL, USD)'),
  termsAcceptedAt: z
    .string()
    .refine((v) => !isNaN(new Date(v).getTime()), { message: 'termsAcceptedAt deve ser uma data ISO 8601 válida' })
    .describe('ISO 8601 datetime do aceite dos termos de uso'),
  termsVersion: z.string().optional().describe('Versão dos termos aceitos (ex: v1)'),
});

export const loginSchema = z.object({
  email: z.string().email().describe('E-mail do usuário'),
  password: z.string().describe('Senha do usuário'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().describe('Refresh token opaco para renovar o access token'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().describe('Refresh token a ser revogado'),
});

export const updateMeSchema = z.object({
  displayName: z.string().min(1).max(100).optional().describe('Nome de exibição'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().describe('Senha atual'),
  newPassword: z.string().min(6).describe('Nova senha com no mínimo 6 caracteres'),
});

export const updateCurrentPlanSchema = z.object({
  planType: z.nativeEnum(PlanType).describe('Plano selecionado pelo usuário'),
});

export class AuthController {
  static async register(
    request: FastifyRequest<{ Body: z.infer<typeof registerSchema> }>,
    reply: FastifyReply,
  ) {
    const data = registerSchema.parse(request.body);
    request.log.debug({ email: data.email }, 'Registration attempt');

    const result = await authService.registerUser(data);

    if ('alreadyExists' in result) {
      return reply.status(400).send({ message: 'User already exists.' });
    }

    request.log.info({ userId: result.userId, email: data.email }, 'User registered successfully');
    const token = await reply.jwtSign({ sub: result.userId, email: result.email });
    return reply.status(201).send({
      userId: result.userId,
      token,
      refreshToken: result.refreshToken,
      message: 'Registration successful',
    });
  }

  static async login(
    request: FastifyRequest<{ Body: z.infer<typeof loginSchema> }>,
    reply: FastifyReply,
  ) {
    const { email, password } = loginSchema.parse(request.body);
    request.log.debug({ email }, 'Login attempt');

    const result = await authService.loginUser(email, password);

    if ('invalidCredentials' in result || 'accountDeleted' in result) {
      if ('accountDeleted' in result) {
        request.log.warn({ email }, 'Login failed: Account deleted');
      } else {
        request.log.warn({ email }, 'Login failed: Invalid credentials');
      }
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    request.log.info({ userId: result.userId, email }, 'User authenticated successfully');
    const token = await reply.jwtSign({ sub: result.userId, email: result.email });
    return reply.status(200).send({ token, refreshToken: result.refreshToken });
  }

  static async refresh(
    request: FastifyRequest<{ Body: z.infer<typeof refreshSchema> }>,
    reply: FastifyReply,
  ) {
    const { refreshToken } = refreshSchema.parse(request.body);

    const result = await authService.refreshTokens(refreshToken);

    if ('invalidToken' in result) {
      request.log.warn('Refresh token inválido, revogado ou expirado');
      return reply.status(401).send({ message: 'Invalid or expired refresh token.' });
    }

    if ('userNotFound' in result) {
      return reply.status(401).send({ message: 'User not found.' });
    }

    const newToken = await reply.jwtSign({ sub: result.userId, email: result.email });
    request.log.info({ userId: result.userId }, 'Token renovado com sucesso');
    return reply.status(200).send({ token: newToken, refreshToken: result.newRefreshToken });
  }

  static async logout(
    request: FastifyRequest<{ Body: z.infer<typeof logoutSchema> }>,
    reply: FastifyReply,
  ) {
    const { refreshToken } = logoutSchema.parse(request.body);
    await authService.revokeRefreshToken(refreshToken);
    return reply.status(204).send();
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const userResponse = await authService.getMe(userId);
    if (!userResponse) return reply.status(404).send({ message: 'User not found.' });
    return reply.send(userResponse);
  }

  static async updateMe(
    request: FastifyRequest<{ Body: z.infer<typeof updateMeSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const data = updateMeSchema.parse(request.body);
    const user = await authService.updateProfile(userId, data.displayName);
    return reply.send(user);
  }

  static async changePassword(
    request: FastifyRequest<{ Body: z.infer<typeof changePasswordSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);

    const result = await authService.changePassword(userId, currentPassword, newPassword);

    if ('notFound' in result) return reply.status(404).send({ message: 'User not found.' });
    if ('wrongPassword' in result) return reply.status(400).send({ message: 'Senha atual incorreta.' });
    return reply.status(204).send();
  }

  static async updateCurrentPlan(
    request: FastifyRequest<{ Body: z.infer<typeof updateCurrentPlanSchema> }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { planType } = updateCurrentPlanSchema.parse(request.body);

    const result = await authService.updateCurrentPlan(userId, planType);

    if ('planNotFound' in result) return reply.status(404).send({ message: 'Plano não encontrado.' });
    if ('userNotFound' in result) return reply.status(404).send({ message: 'User not found.' });
    return reply.send(result.userResponse);
  }

  static async uploadAvatar(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });

    const buffer = await file.toBuffer();
    const result = await authService.uploadAvatar(userId, file.mimetype, buffer);

    if ('invalidType' in result) {
      return reply.status(400).send({ message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.' });
    }
    if ('tooLarge' in result) {
      return reply.status(400).send({ message: 'Arquivo muito grande. Máximo 2 MB.' });
    }

    return reply.send({ avatarUrl: result.avatarUrl });
  }
}
