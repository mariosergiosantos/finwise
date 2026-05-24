import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import type { FastifyReply, FastifyRequest } from 'fastify';
import bcrypt from 'bcrypt';
import { PlanType, SubscriptionStatus } from '@prisma/client';
import { getCurrentPlanInfo } from './current-plan';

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

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createRefreshToken(userId: string): Promise<string> {
  const token = crypto.randomBytes(40).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 dias
  await prisma.refreshToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt }
  });
  return token;
}

async function getAuthenticatedUserResponse(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, createdAt: true, profile: true, deletedAt: true }
  });

  if (!user || user.deletedAt) {
    return null;
  }

  const currentPlan = await getCurrentPlanInfo(userId);
  const { deletedAt: _, ...userResponse } = user;
  return { ...userResponse, currentPlan };
}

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
        termsAcceptedAt: new Date(data.termsAcceptedAt),
        termsVersion: data.termsVersion,
        profile: {
          create: {
            displayName: data.email.split('@')[0],
          }
        }
      }
    });

    // Auto-assign plano FREE ao novo usuário
    const freePlan = await prisma.plan.findUniqueOrThrow({ where: { type: 'FREE' } });
    await prisma.userSubscription.create({
      data: { userId: user.id, planId: freePlan.id, status: 'ACTIVE' },
    });

    request.log.info({ userId: user.id, email: data.email }, 'User registered successfully');

    const token = await reply.jwtSign({ sub: user.id, email: user.email });
    const refreshToken = await createRefreshToken(user.id);

    return reply.status(201).send({
      userId: user.id,
      token,
      refreshToken,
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

    if (user.deletedAt) {
      request.log.warn({ email }, 'Login failed: Account deleted');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      request.log.warn({ email }, 'Login failed: Invalid credentials');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    request.log.info({ userId: user.id, email }, 'User authenticated successfully');

    const token = await reply.jwtSign({ sub: user.id, email: user.email });
    const refreshToken = await createRefreshToken(user.id);

    return reply.status(200).send({ token, refreshToken });
  }

  static async refresh(
    request: FastifyRequest<{ Body: z.infer<typeof refreshSchema> }>,
    reply: FastifyReply
  ) {
    const { refreshToken } = refreshSchema.parse(request.body);
    const tokenHash = hashToken(refreshToken);

    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (!stored || stored.revoked || stored.expiresAt < new Date()) {
      request.log.warn('Refresh token inválido, revogado ou expirado');
      return reply.status(401).send({ message: 'Invalid or expired refresh token.' });
    }

    // Revogar token atual (rotação)
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true }
    });

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user) {
      return reply.status(401).send({ message: 'User not found.' });
    }

    const newToken = await reply.jwtSign({ sub: user.id, email: user.email });
    const newRefreshToken = await createRefreshToken(user.id);

    request.log.info({ userId: user.id }, 'Token renovado com sucesso');

    return reply.status(200).send({ token: newToken, refreshToken: newRefreshToken });
  }

  static async logout(
    request: FastifyRequest<{ Body: z.infer<typeof logoutSchema> }>,
    reply: FastifyReply
  ) {
    const { refreshToken } = logoutSchema.parse(request.body);
    const tokenHash = hashToken(refreshToken);

    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true }
    });

    return reply.status(204).send();
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const userResponse = await getAuthenticatedUserResponse(userId);
    if (!userResponse) {
      return reply.status(404).send({ message: 'User not found.' });
    }
    return reply.send(userResponse);
  }

  static async updateMe(
    request: FastifyRequest<{ Body: z.infer<typeof updateMeSchema> }>,
    reply: FastifyReply
  ) {
    const { sub: userId } = request.user as { sub: string };
    const data = updateMeSchema.parse(request.body);

    await prisma.profile.upsert({
      where: { userId },
      create: { userId, displayName: data.displayName },
      update: { displayName: data.displayName },
    });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, createdAt: true, profile: true }
    });

    return reply.send(user);
  }

  static async changePassword(
    request: FastifyRequest<{ Body: z.infer<typeof changePasswordSchema> }>,
    reply: FastifyReply
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    const isValid = await bcrypt.compare(currentPassword, user.password);
    if (!isValid) {
      return reply.status(400).send({ message: 'Senha atual incorreta.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });

    return reply.status(204).send();
  }

  static async updateCurrentPlan(
    request: FastifyRequest<{ Body: z.infer<typeof updateCurrentPlanSchema> }>,
    reply: FastifyReply
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { planType } = updateCurrentPlanSchema.parse(request.body);

    const [plan, existingSubscription] = await Promise.all([
      prisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true },
      }),
      prisma.userSubscription.findUnique({
        where: { userId },
        select: { hadTrial: true, status: true },
      }),
    ]);

    if (!plan || !plan.isActive) {
      return reply.status(404).send({ message: 'Plano não encontrado.' });
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    await prisma.userSubscription.upsert({
      where: { userId },
      create: {
        userId,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
      update: {
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
    });

    if (plan.type === PlanType.FAMILY) {
      await prisma.familyGroup.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    }

    const userResponse = await getAuthenticatedUserResponse(userId);
    if (!userResponse) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(userResponse);
  }

  static async uploadAvatar(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const file = await request.file();
    if (!file) {
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(file.mimetype)) {
      return reply.status(400).send({ message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.' });
    }

    const buffer = await file.toBuffer();
    if (buffer.length > 2 * 1024 * 1024) {
      return reply.status(400).send({ message: 'Arquivo muito grande. Máximo 2 MB.' });
    }

    const avatarUrl = `data:${file.mimetype};base64,${buffer.toString('base64')}`;

    await prisma.profile.upsert({
      where: { userId },
      create: { userId, avatarUrl },
      update: { avatarUrl },
    });

    return reply.send({ avatarUrl });
  }
}
