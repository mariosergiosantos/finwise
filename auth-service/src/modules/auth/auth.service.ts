import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { prisma } from '../../lib/prisma';
import { detectImageType } from '../../lib/file-signature';
import { notifyUser } from '../../lib/notify-user';
import { notificationServiceClient } from '../../lib/notification-service.client';
import {
  RESET_CODE_TTL_SECONDS,
  RESET_RESEND_COOLDOWN_SECONDS,
  consumeResetCode,
  reserveResetCodeSend,
  storeResetCode,
} from '../../lib/password-reset-code';
import {
  VERIFY_CODE_TTL_SECONDS,
  VERIFY_RESEND_COOLDOWN_SECONDS,
  consumeVerifyCode,
  reserveVerifyCodeSend,
  storeVerifyCode,
} from '../../lib/email-verification-code';
import { createServiceLogger } from '../../lib/logger-instance';
import { toOnboardingState, type OnboardingState } from '../onboarding/onboarding.service';
import { getCurrentPlanInfo, type CurrentPlanInfo } from './current-plan';
import type { PlanType } from './plan.types';

type UserResponse = {
  id: string;
  email: string;
  createdAt: Date;
  profile: unknown;
  emailVerified: boolean;
  onboarding: OnboardingState;
  currentPlan: CurrentPlanInfo;
};

export type AccessTokenClaims = {
  sub: string;
  email: string;
  planType: PlanType;
};

export type RequestPasswordResetResult =
  | { accepted: true; resendAvailableIn: number }
  | { limited: true; reason: 'cooldown' | 'hourly_limit'; retryAfter: number }
  | { unavailable: true };

export type ResetPasswordResult = { ok: true } | { invalidCode: true } | { unavailable: true };

export type SendEmailVerificationResult =
  | { sent: true; resendAvailableIn: number }
  | { alreadyVerified: true }
  | { limited: true; reason: 'cooldown' | 'hourly_limit'; retryAfter: number }
  | { notFound: true }
  | { unavailable: true };

export type ConfirmEmailVerificationResult =
  | { verified: true }
  | { alreadyVerified: true }
  | { invalidCode: true }
  | { notFound: true }
  | { unavailable: true };

const log = createServiceLogger('AuthService');

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * AUTH-05: janela em que reapresentar um refresh ja rotacionado e tratado como
 * corrida legitima (duas abas renovando juntas com o mesmo cookie) e nao como
 * reuso. Fora dela, ou se o sucessor ja foi revogado, e reuso.
 */
const REFRESH_REUSE_GRACE_MS = 10_000;

type StoredRefreshToken = {
  id: string;
  userId: string;
  revoked: boolean;
  replacedById: string | null;
  expiresAt: Date;
};

type RefreshResult =
  | { userId: string; email: string; newRefreshToken: string }
  | { invalidToken: true }
  | { userNotFound: true };

export class AuthService {
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private buildRefreshToken(userId: string) {
    const token = crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    return { token, data: { userId, tokenHash: this.hashToken(token), expiresAt } };
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const { token, data } = this.buildRefreshToken(userId);
    await prisma.refreshToken.create({ data });
    return token;
  }

  private async getAuthenticatedUserResponse(userId: string): Promise<UserResponse | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        createdAt: true,
        deletedAt: true,
        emailVerifiedAt: true,
        profile: {
          select: {
            displayName: true,
            avatarUrl: true,
            onboardingSteps: true,
            onboardingCompletedAt: true,
            onboardingDismissedAt: true,
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      return null;
    }

    const currentPlan = await getCurrentPlanInfo(userId);
    const { deletedAt: _deletedAt, emailVerifiedAt, profile, ...userResponse } = user;

    // O estado do onboarding mora no Profile, mas e exposto como bloco proprio
    // para nao acoplar o contrato do frontend ao formato das colunas.
    const { onboardingSteps: _s, onboardingCompletedAt: _c, onboardingDismissedAt: _d, ...publicProfile } =
      profile ?? {};

    return {
      ...userResponse,
      emailVerified: Boolean(emailVerifiedAt),
      profile: profile ? publicProfile : null,
      onboarding: toOnboardingState(profile),
      currentPlan,
    };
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
    displayName?: string;
    currency: string;
    termsAcceptedAt: string;
    termsVersion?: string;
  }): Promise<{ userId: string; email: string; refreshToken: string } | { alreadyExists: true }> {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });

    if (existing) {
      return { alreadyExists: true };
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);
    const displayName = data.displayName?.trim() || data.email.split('@')[0];

    const user = await prisma.user.create({
      data: {
        email: data.email,
        password: hashedPassword,
        termsAcceptedAt: new Date(data.termsAcceptedAt),
        termsVersion: data.termsVersion,
        profile: {
          create: { displayName },
        },
      },
    });

    const refreshToken = await this.createRefreshToken(user.id);

    await notifyUser(user.id, {
      templateKey: 'welcome',
      templateData: { displayName, email: user.email },
      subject: 'Bem-vindo(a) ao FinWise!',
      fallbackBody: 'Ola! Sua conta FinWise foi criada com sucesso.',
      idempotencyKey: `welcome:${user.id}`,
    });

    // O cadastro nao pode falhar por causa do e-mail de confirmacao: se nao sair agora,
    // a pessoa pede o reenvio pelo aviso no app.
    try {
      await this.sendEmailVerification(user.id);
    } catch (error) {
      log.warn({ userId: user.id, error: error instanceof Error ? error.message : String(error) }, 'Falha ao enviar o codigo de confirmacao no cadastro');
    }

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

  /**
   * Rotaciona o refresh token (AUTH-05). O sucessor e criado antes e a revogacao
   * do atual e condicional (`revoked: false`), entao so uma requisicao vence a
   * corrida. Quem perde, ou quem apresenta um token ja rotacionado, passa por
   * `resolveRevokedToken`: corrida entre abas recebe um token; reuso derruba
   * todas as sessoes do usuario.
   */
  async refreshTokens(refreshToken: string): Promise<RefreshResult> {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (!stored || stored.expiresAt < new Date()) {
      return { invalidToken: true };
    }

    if (stored.revoked) {
      return this.resolveRevokedToken(stored);
    }

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || user.deletedAt) {
      await prisma.refreshToken.updateMany({ where: { id: stored.id, revoked: false }, data: { revoked: true } });
      return { userNotFound: true };
    }

    const next = this.buildRefreshToken(user.id);
    const candidate = await prisma.refreshToken.create({ data: next.data });
    const claimed = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revoked: false },
      data: { revoked: true, replacedById: candidate.id },
    });

    if (claimed.count === 1) {
      return { userId: user.id, email: user.email, newRefreshToken: next.token };
    }

    // Outra requisicao revogou este token entre a leitura e o claim.
    const current = await prisma.refreshToken.findUnique({ where: { id: stored.id } });
    if (current && (await this.isConcurrentRotation(current))) {
      return { userId: user.id, email: user.email, newRefreshToken: next.token };
    }

    await prisma.refreshToken.deleteMany({ where: { id: candidate.id } });
    return this.rejectRevokedToken(current ?? stored);
  }

  private async resolveRevokedToken(stored: StoredRefreshToken): Promise<RefreshResult> {
    if (!(await this.isConcurrentRotation(stored))) {
      return this.rejectRevokedToken(stored);
    }

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || user.deletedAt) {
      return { userNotFound: true };
    }

    const newRefreshToken = await this.createRefreshToken(user.id);
    return { userId: user.id, email: user.email, newRefreshToken };
  }

  /** Rotacionado ha pouco e o sucessor segue valido: e a outra aba, nao reuso. */
  private async isConcurrentRotation(token: StoredRefreshToken): Promise<boolean> {
    if (!token.replacedById) return false;

    const successor = await prisma.refreshToken.findUnique({ where: { id: token.replacedById } });
    if (!successor || successor.revoked) return false;

    const successorIssuedAt = successor.expiresAt.getTime() - REFRESH_TOKEN_TTL_MS;
    return Date.now() - successorIssuedAt <= REFRESH_REUSE_GRACE_MS;
  }

  /**
   * Token revogado por rotacao e reapresentado fora da janela: alguem guardou
   * uma copia. Revoga todos os refresh tokens do usuario. Revogacao explicita
   * (logout, troca de senha, exclusao) nao tem sucessor e so recebe 401.
   */
  private async rejectRevokedToken(token: StoredRefreshToken): Promise<RefreshResult> {
    if (token.replacedById) {
      await prisma.refreshToken.updateMany({
        where: { userId: token.userId, revoked: false },
        data: { revoked: true },
      });
      log.warn({ userId: token.userId }, 'Reuso de refresh token rotacionado: todas as sessoes foram encerradas');
    }
    return { invalidToken: true };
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
  ): Promise<{ ok: true; refreshToken: string } | { notFound: true } | { wrongPassword: true }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || user.deletedAt) {
      return { notFound: true };
    }

    const isValid = await bcrypt.compare(currentPassword, user.password);

    if (!isValid) {
      return { wrongPassword: true };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // AUTH-01: trocar a senha encerra as sessoes dos outros dispositivos. Quem
    // trocou continua logado com um refresh novo (o controller grava no cookie),
    // criado na mesma transacao da revogacao.
    const next = this.buildRefreshToken(user.id);
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } }),
      prisma.refreshToken.updateMany({ where: { userId: user.id, revoked: false }, data: { revoked: true } }),
      prisma.refreshToken.create({ data: next.data }),
    ]);

    await this.notifyPasswordChanged(user.id, user.email);

    return { ok: true, refreshToken: next.token };
  }

  /**
   * Envia um codigo de recuperacao para o e-mail, se a conta existir e estiver
   * ativa. Os limites de envio sao aplicados antes da busca do usuario, entao a
   * resposta e a mesma para e-mails cadastrados ou nao.
   */
  async requestPasswordReset(email: string): Promise<RequestPasswordResetResult> {
    const reservation = await reserveResetCodeSend(email);
    if (!('ok' in reservation)) return reservation;

    const user = await prisma.user.findUnique({
      where: { email: email.trim() },
      include: { profile: true },
    });

    if (!user || user.deletedAt) {
      return { accepted: true, resendAvailableIn: RESET_RESEND_COOLDOWN_SECONDS };
    }

    const stored = await storeResetCode(email, user.id);
    if ('unavailable' in stored) return stored;

    await notificationServiceClient.sendTransactionalEmail({
      recipient: user.email,
      templateKey: 'password-reset-code',
      templateData: {
        displayName: user.profile?.displayName ?? user.email.split('@')[0],
        code: stored.code,
        expiresInMinutes: RESET_CODE_TTL_SECONDS / 60,
        product: 'FinWise',
      },
      subject: 'Seu codigo de recuperacao de senha - FinWise',
      fallbackBody: `Seu codigo de recuperacao de senha e ${stored.code}. Ele e valido por 30 minutos.`,
      idempotencyKey: `password-reset:${user.id}:${crypto.randomUUID()}`,
    });

    return { accepted: true, resendAvailableIn: RESET_RESEND_COOLDOWN_SECONDS };
  }

  /**
   * Troca a senha usando o codigo recebido por e-mail e encerra todas as sessoes
   * (refresh tokens). Os access tokens ja emitidos expiram sozinhos em 15 min;
   * `revokeUser` nao e usado aqui porque bloquearia tambem o novo login.
   */
  async resetPasswordWithCode(email: string, code: string, newPassword: string): Promise<ResetPasswordResult> {
    const consumed = await consumeResetCode(email, code);
    if ('unavailable' in consumed) return consumed;
    if ('invalid' in consumed) return { invalidCode: true };

    const user = await prisma.user.findUnique({ where: { id: consumed.subjectId } });
    if (!user || user.deletedAt) return { invalidCode: true };

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { password: hashedPassword } }),
      prisma.refreshToken.updateMany({ where: { userId: user.id, revoked: false }, data: { revoked: true } }),
    ]);

    await this.notifyPasswordChanged(user.id, user.email);

    return { ok: true };
  }

  /**
   * Envia (ou reenvia) o codigo de confirmacao para o e-mail da conta autenticada. Os limites
   * de envio (60 s entre envios, 5 por hora) valem tambem para o envio feito no cadastro.
   */
  async sendEmailVerification(userId: string): Promise<SendEmailVerificationResult> {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { profile: true } });
    if (!user || user.deletedAt) return { notFound: true };
    if (user.emailVerifiedAt) return { alreadyVerified: true };

    const reservation = await reserveVerifyCodeSend(userId);
    if (!('ok' in reservation)) return reservation;

    const stored = await storeVerifyCode(userId, user.email);
    if ('unavailable' in stored) return stored;

    await notificationServiceClient.sendTransactionalEmail({
      recipient: user.email,
      templateKey: 'email-verification-code',
      templateData: {
        displayName: user.profile?.displayName ?? user.email.split('@')[0],
        code: stored.code,
        expiresInMinutes: VERIFY_CODE_TTL_SECONDS / 60,
        product: 'FinWise',
      },
      subject: 'Confirme seu e-mail - FinWise',
      fallbackBody: `Seu codigo para confirmar o e-mail no FinWise e ${stored.code}. Ele e valido por 30 minutos.`,
      idempotencyKey: `email-verification:${user.id}:${crypto.randomUUID()}`,
    });

    return { sent: true, resendAvailableIn: VERIFY_RESEND_COOLDOWN_SECONDS };
  }

  /** Confere o codigo recebido por e-mail e marca o e-mail da conta como confirmado. */
  async confirmEmailVerification(userId: string, code: string): Promise<ConfirmEmailVerificationResult> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) return { notFound: true };
    if (user.emailVerifiedAt) return { alreadyVerified: true };

    const consumed = await consumeVerifyCode(userId, user.email, code);
    if ('unavailable' in consumed) return consumed;
    if ('invalid' in consumed) return { invalidCode: true };

    await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    return { verified: true };
  }

  /** Aviso de seguranca: ignora preferencias de notificacao e vai sempre por e-mail. */
  private async notifyPasswordChanged(userId: string, email: string): Promise<void> {
    let displayName: string | null | undefined;
    try {
      const profile = await prisma.profile.findUnique({ where: { userId } });
      displayName = profile?.displayName;
    } catch {
      // O nome e cosmetico: sem ele o aviso usa o prefixo do e-mail.
    }

    await notificationServiceClient.sendTransactionalEmail({
      recipient: email,
      templateKey: 'password-changed',
      templateData: {
        displayName: displayName ?? email.split('@')[0],
        changedAt: new Date().toISOString(),
        product: 'FinWise',
      },
      subject: 'Sua senha foi alterada - FinWise',
      fallbackBody: 'A senha da sua conta FinWise foi alterada. Se nao foi voce, entre no sistema e altere sua senha.',
      idempotencyKey: `password-changed:${userId}:${crypto.randomUUID()}`,
    });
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

    // Achado 11 (pentest 2026-09-26): o `Content-Type` do multipart e informado
    // pelo cliente e falsificavel. Confirma a assinatura real do arquivo (magic
    // bytes) e rejeita quando nao corresponde a uma imagem suportada ou diverge
    // do mimetype declarado.
    const detectedType = detectImageType(buffer);
    if (!detectedType || detectedType !== mimetype) {
      return { invalidType: true };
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

  async getInternalUsersByIds(userIds: string[]) {
    const users = await prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null },
      select: {
        id: true,
        email: true,
        profile: { select: { displayName: true } },
      },
    });

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      displayName: user.profile?.displayName ?? null,
    }));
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
