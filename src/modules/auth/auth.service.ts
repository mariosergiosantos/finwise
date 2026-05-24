import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { PlanType, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo, type CurrentPlanInfo } from './current-plan';

type UserResponse = {
  id: string;
  email: string;
  createdAt: Date;
  profile: unknown;
  currentPlan: CurrentPlanInfo;
};

export class AuthService {
  private _hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async _createRefreshToken(userId: string): Promise<string> {
    const token = crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.refreshToken.create({
      data: { userId, tokenHash: this._hashToken(token), expiresAt },
    });
    return token;
  }

  private async _getAuthenticatedUserResponse(userId: string): Promise<UserResponse | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, createdAt: true, profile: true, deletedAt: true },
    });

    if (!user || user.deletedAt) return null;

    const currentPlan = await getCurrentPlanInfo(userId);
    const { deletedAt: _, ...userResponse } = user;
    return { ...userResponse, currentPlan };
  }

  async registerUser(data: {
    email: string;
    password: string;
    currency: string;
    termsAcceptedAt: string;
    termsVersion?: string;
  }): Promise<{ userId: string; email: string; refreshToken: string } | { alreadyExists: true }> {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return { alreadyExists: true };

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

    const freePlan = await prisma.plan.findUniqueOrThrow({ where: { type: 'FREE' } });
    await prisma.userSubscription.create({
      data: { userId: user.id, planId: freePlan.id, status: 'ACTIVE' },
    });

    const refreshToken = await this._createRefreshToken(user.id);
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

    if (!user) return { invalidCredentials: true };
    if (user.deletedAt) return { accountDeleted: true };

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) return { invalidCredentials: true };

    const refreshToken = await this._createRefreshToken(user.id);
    return { userId: user.id, email: user.email, refreshToken };
  }

  async refreshTokens(refreshToken: string): Promise<
    | { userId: string; email: string; newRefreshToken: string }
    | { invalidToken: true }
    | { userNotFound: true }
  > {
    const tokenHash = this._hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (!stored || stored.revoked || stored.expiresAt < new Date()) {
      return { invalidToken: true };
    }

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true },
    });

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user) return { userNotFound: true };

    const newRefreshToken = await this._createRefreshToken(user.id);
    return { userId: user.id, email: user.email, newRefreshToken };
  }

  async revokeRefreshToken(refreshToken: string): Promise<void> {
    const tokenHash = this._hashToken(refreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true },
    });
  }

  async getMe(userId: string): Promise<UserResponse | null> {
    return this._getAuthenticatedUserResponse(userId);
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

    if (!user) throw new Error('User not found after profile update');
    return user;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true } | { notFound: true } | { wrongPassword: true }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { notFound: true };

    const isValid = await bcrypt.compare(currentPassword, user.password);
    if (!isValid) return { wrongPassword: true };

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });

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
      prisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true },
      }),
      prisma.userSubscription.findUnique({
        where: { userId },
        select: { hadTrial: true, status: true },
      }),
    ]);

    if (!plan || !plan.isActive) return { planNotFound: true };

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

    const userResponse = await this._getAuthenticatedUserResponse(userId);
    if (!userResponse) return { userNotFound: true };

    return { userResponse };
  }

  async uploadAvatar(
    userId: string,
    mimetype: string,
    buffer: Buffer,
  ): Promise<{ avatarUrl: string } | { invalidType: true } | { tooLarge: true }> {
    const ALLOWED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!ALLOWED.includes(mimetype)) return { invalidType: true };
    if (buffer.length > 2 * 1024 * 1024) return { tooLarge: true };

    const avatarUrl = `data:${mimetype};base64,${buffer.toString('base64')}`;
    await prisma.profile.upsert({
      where: { userId },
      create: { userId, avatarUrl },
      update: { avatarUrl },
    });

    return { avatarUrl };
  }
}

export const authService = new AuthService();
