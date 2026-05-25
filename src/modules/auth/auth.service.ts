import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { PlanType, SubscriptionStatus } from '@prisma/client';
import { authServiceSyncClient } from '../../lib/auth-service-sync.client';
import { billingServiceSyncClient } from '../../lib/billing-service-sync.client';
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
    const tokenHash = this._hashToken(token);
    await prisma.refreshToken.create({
      data: { userId, tokenHash, expiresAt },
    });
    await authServiceSyncClient.syncRefreshToken({
      userId,
      tokenHash,
      expiresAt,
      revoked: false,
    });
    return token;
  }

  private async _syncUserById(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        password: true,
        termsAcceptedAt: true,
        termsVersion: true,
        deletedAt: true,
        purgeScheduledAt: true,
      },
    });

    if (!user) return;

    await authServiceSyncClient.syncUser({
      id: user.id,
      email: user.email,
      password: user.password,
      termsAcceptedAt: user.termsAcceptedAt ?? null,
      termsVersion: user.termsVersion ?? null,
      deletedAt: user.deletedAt ?? null,
      purgeScheduledAt: user.purgeScheduledAt ?? null,
    });
  }

  private async _syncProfile(userId: string, payload: { displayName?: string | null; avatarUrl?: string | null }): Promise<void> {
    await authServiceSyncClient.syncProfile({ userId, ...payload });
  }

  private async _syncSubscription(userId: string): Promise<void> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      select: {
        userId: true,
        planId: true,
        status: true,
        trialEndsAt: true,
        hadTrial: true,
      },
    });

    if (!subscription) return;

    await billingServiceSyncClient.syncUserSubscription({
      userId: subscription.userId,
      planId: subscription.planId,
      status: subscription.status,
      trialEndsAt: subscription.trialEndsAt ?? null,
      hadTrial: subscription.hadTrial,
    });
  }

  private async _syncFamilyGroup(ownerId: string): Promise<void> {
    const familyGroup = await prisma.familyGroup.findUnique({
      where: { ownerId },
      select: { ownerId: true, maxMembers: true },
    });

    if (!familyGroup) return;

    await billingServiceSyncClient.syncFamilyGroup({
      ownerId: familyGroup.ownerId,
      maxMembers: familyGroup.maxMembers,
    });
  }

  private async _syncRevokedRefreshToken(stored: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await authServiceSyncClient.syncRefreshToken({
      userId: stored.userId,
      tokenHash: stored.tokenHash,
      expiresAt: stored.expiresAt,
      revoked: true,
    });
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
    await this._syncUserById(user.id);
    await this._syncProfile(user.id, { displayName: data.email.split('@')[0] });

    const freePlan = await prisma.plan.findUniqueOrThrow({ where: { type: 'FREE' } });
    await prisma.userSubscription.create({
      data: { userId: user.id, planId: freePlan.id, status: 'ACTIVE' },
    });
    await this._syncSubscription(user.id);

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
    await this._syncRevokedRefreshToken({
      userId: stored.userId,
      tokenHash: stored.tokenHash,
      expiresAt: stored.expiresAt,
    });

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user) return { userNotFound: true };

    const newRefreshToken = await this._createRefreshToken(user.id);
    return { userId: user.id, email: user.email, newRefreshToken };
  }

  async revokeRefreshToken(refreshToken: string): Promise<void> {
    const tokenHash = this._hashToken(refreshToken);
    const refreshTokenModel = prisma.refreshToken as typeof prisma.refreshToken & {
      findUnique?: typeof prisma.refreshToken.findUnique;
    };
    const stored = typeof refreshTokenModel.findUnique === 'function'
      ? await refreshTokenModel.findUnique({
          where: { tokenHash },
          select: {
            userId: true,
            tokenHash: true,
            expiresAt: true,
          },
        })
      : null;

    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true },
    });

    if (stored) {
      await this._syncRevokedRefreshToken(stored);
    }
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
    await this._syncProfile(userId, { displayName: displayName ?? null });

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
    await this._syncUserById(userId);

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
    await this._syncSubscription(userId);

    if (plan.type === PlanType.FAMILY) {
      await prisma.familyGroup.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
      await this._syncFamilyGroup(userId);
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
    await this._syncProfile(userId, { avatarUrl });

    return { avatarUrl };
  }
}

export const authService = new AuthService();
