import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { PlanType, SubscriptionStatus } from '../../generated/billing-client';
import { billingPrisma } from '../../lib/billing-prisma';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo, type CurrentPlanInfo } from './current-plan';

type UserResponse = {
  id: string;
  email: string;
  createdAt: Date;
  profile: unknown;
  currentPlan: CurrentPlanInfo;
};

export type AccessTokenClaims = {
  sub: string;
  email: string;
  planType: PlanType;
};

export class AuthService {
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const token = crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: { userId, tokenHash: this.hashToken(token), expiresAt },
    });

    return token;
  }

  private async getAuthenticatedUserResponse(userId: string): Promise<UserResponse | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, createdAt: true, profile: true, deletedAt: true },
    });

    if (!user || user.deletedAt) {
      return null;
    }

    const currentPlan = await getCurrentPlanInfo(userId);
    const { deletedAt: _deletedAt, ...userResponse } = user;
    return { ...userResponse, currentPlan };
  }

  async buildAccessTokenClaims(userId: string, email: string): Promise<AccessTokenClaims> {
    const currentPlan = await getCurrentPlanInfo(userId);

    return {
      sub: userId,
      email,
      planType: currentPlan.effectivePlanType,
    };
  }

  async registerUser(data: {
    email: string;
    password: string;
    currency: string;
    termsAcceptedAt: string;
    termsVersion?: string;
  }): Promise<{ userId: string; email: string; refreshToken: string } | { alreadyExists: true }> {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });

    if (existing) {
      return { alreadyExists: true };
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
          },
        },
      },
    });

    try {
      const freePlan = await billingPrisma.plan.findUniqueOrThrow({ where: { type: PlanType.FREE } });

      await billingPrisma.userSubscription.create({
        data: { userId: user.id, planId: freePlan.id, status: SubscriptionStatus.ACTIVE },
      });
    } catch (error) {
      await prisma.user.delete({ where: { id: user.id } });
      throw error;
    }

    const refreshToken = await this.createRefreshToken(user.id);
    return { userId: user.id, email: user.email, refreshToken };
  }

  async loginUser(
    email: string,
    password: string,
  ): Promise<
    | { userId: string; email: string; refreshToken: string }
    | { invalidCredentials: true }
    | { accountDeleted: true }
  > {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return { invalidCredentials: true };
    }

    if (user.deletedAt) {
      return { accountDeleted: true };
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return { invalidCredentials: true };
    }

    const refreshToken = await this.createRefreshToken(user.id);
    return { userId: user.id, email: user.email, refreshToken };
  }

  async refreshTokens(refreshToken: string): Promise<
    | { userId: string; email: string; newRefreshToken: string }
    | { invalidToken: true }
    | { userNotFound: true }
  > {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (!stored || stored.revoked || stored.expiresAt < new Date()) {
      return { invalidToken: true };
    }

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true },
    });

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });

    if (!user || user.deletedAt) {
      return { userNotFound: true };
    }

    const newRefreshToken = await this.createRefreshToken(user.id);
    return { userId: user.id, email: user.email, newRefreshToken };
  }

  async revokeRefreshToken(refreshToken: string): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);

    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true },
    });
  }

  async getMe(userId: string): Promise<UserResponse | null> {
    return this.getAuthenticatedUserResponse(userId);
  }

  async updateProfile(
    userId: string,
    displayName?: string,
  ): Promise<{ id: string; email: string; createdAt: Date; profile: unknown }> {
    await prisma.profile.upsert({
      where: { userId },
      create: { userId, displayName },
      update: { displayName },
    });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, createdAt: true, profile: true },
    });

    if (!user) {
      throw new Error('User not found after profile update');
    }

    return user;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true } | { notFound: true } | { wrongPassword: true }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || user.deletedAt) {
      return { notFound: true };
    }

    const isValid = await bcrypt.compare(currentPassword, user.password);

    if (!isValid) {
      return { wrongPassword: true };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    return { ok: true };
  }

  async updateCurrentPlan(
    userId: string,
    planType: PlanType,
  ): Promise<
    | { userResponse: UserResponse }
    | { planNotFound: true }
    | { userNotFound: true }
  > {
    const [plan, existingSubscription] = await Promise.all([
      billingPrisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true },
      }),
      billingPrisma.userSubscription.findUnique({
        where: { userId },
        select: { hadTrial: true, status: true },
      }),
    ]);

    if (!plan || !plan.isActive) {
      return { planNotFound: true };
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    await billingPrisma.userSubscription.upsert({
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
      await billingPrisma.familyGroup.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    }

    const userResponse = await this.getAuthenticatedUserResponse(userId);

    if (!userResponse) {
      return { userNotFound: true };
    }

    return { userResponse };
  }

  async uploadAvatar(
    userId: string,
    mimetype: string,
    buffer: Buffer,
  ): Promise<{ avatarUrl: string } | { invalidType: true } | { tooLarge: true }> {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

    if (!allowedTypes.includes(mimetype)) {
      return { invalidType: true };
    }

    if (buffer.length > 2 * 1024 * 1024) {
      return { tooLarge: true };
    }

    const avatarUrl = `data:${mimetype};base64,${buffer.toString('base64')}`;

    await prisma.profile.upsert({
      where: { userId },
      create: { userId, avatarUrl },
      update: { avatarUrl },
    });

    return { avatarUrl };
  }

  async getInternalUserById(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        deletedAt: true,
        purgeScheduledAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return user;
  }

  async getInternalUserByEmail(email: string) {
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        deletedAt: true,
        purgeScheduledAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return user;
  }
}

export const authService = new AuthService();
