import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { redis } from '../../lib/redis';
import { env } from '../../config/env';
import {
  adminRefreshKey as refreshKey,
  revokeAllAdminSessions,
  trackAdminRefreshToken,
  untrackAdminRefreshToken,
} from '../../lib/admin-session-revocation';
import { ADMIN_REFRESH_AUDIENCE } from '../../middlewares/verify-admin-jwt';
import { notificationServiceClient } from '../../lib/notification-service.client';
import {
  RESET_CODE_TTL_SECONDS,
  RESET_RESEND_COOLDOWN_SECONDS,
  consumeResetCode,
  reserveResetCodeSend,
  storeResetCode,
} from '../../lib/password-reset-code';

/** Mesmo custo usado em admins.service.ts. */
const BCRYPT_ROUNDS = 12;
const PRODUCT = 'FinWise Admin';

export type RequestPasswordResetResult =
  | { accepted: true; resendAvailableIn: number }
  | { limited: true; reason: 'cooldown' | 'hourly_limit'; retryAfter: number }
  | { unavailable: true };

export type ResetPasswordResult = { ok: true } | { invalidCode: true } | { unavailable: true };

/**
 * Ruling P11 (rodada 1 da Fase 5, revisao do achado 13): a trava de login por
 * conta (login-lockout.ts) so deve contar tentativas com credencial invalida
 * (usuario inexistente/inativo, senha errada) — nunca erros de infraestrutura
 * que aconteçam DEPOIS da senha ja ter sido validada (Prisma, Redis do refresh
 * token, log de auditoria). Uma classe dedicada deixa o controller discriminar
 * via `instanceof` em vez de um catch generico que contaria qualquer falha.
 */
export class InvalidAdminCredentialsError extends Error {
  statusCode = 401;

  constructor(message = 'Credenciais inválidas') {
    super(message);
    this.name = 'InvalidAdminCredentialsError';
  }
}

export class AdminAuthService {
  async login(
    email: string,
    password: string,
    signFn: (payload: Record<string, unknown>, opts?: { expiresIn: string }) => Promise<string>,
    ipAddress?: string,
  ): Promise<{ accessToken: string; refreshToken: string; admin: { id: string; email: string; role: string } }> {
    const admin = await adminPrisma.adminUser.findUnique({ where: { email } });

    if (!admin || !admin.isActive) {
      throw new InvalidAdminCredentialsError();
    }

    const passwordMatch = await bcrypt.compare(password, admin.passwordHash);
    if (!passwordMatch) {
      throw new InvalidAdminCredentialsError();
    }

    await adminPrisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = await signFn({ sub: admin.id, role: admin.role, email: admin.email });
    const refreshToken = await this.issueRefreshToken(admin.id, admin.role, admin.email, signFn);

    await logAdminAction({
      adminId: admin.id,
      action: 'auth.login',
      targetType: 'AdminUser',
      targetId: admin.id,
      ipAddress,
    });

    return {
      accessToken,
      refreshToken,
      admin: { id: admin.id, email: admin.email, role: admin.role },
    };
  }

  async refresh(
    token: string,
    signFn: (payload: Record<string, unknown>, opts?: { expiresIn: string }) => Promise<string>,
    verifyFn: (token: string) => Promise<Record<string, unknown>>,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    let payload: Record<string, unknown>;
    try {
      payload = await verifyFn(token);
    } catch {
      throw Object.assign(new Error('Refresh token inválido ou expirado'), { statusCode: 401 });
    }

    if (payload.type !== 'refresh' || typeof payload.jti !== 'string') {
      throw Object.assign(new Error('Token não é um refresh token válido'), { statusCode: 401 });
    }

    const stored = await redis.get(refreshKey(payload.jti));
    if (!stored) {
      throw Object.assign(new Error('Refresh token expirado ou revogado'), { statusCode: 401 });
    }

    await redis.del(refreshKey(payload.jti));

    const { adminId } = JSON.parse(stored) as { adminId: string };
    await untrackAdminRefreshToken(adminId, payload.jti);

    const admin = await adminPrisma.adminUser.findUnique({
      where: { id: adminId },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!admin || !admin.isActive) {
      throw Object.assign(new Error('Conta de admin inativa ou não encontrada'), { statusCode: 401 });
    }

    const accessToken = await signFn({ sub: admin.id, role: admin.role, email: admin.email });
    const newRefreshToken = await this.issueRefreshToken(admin.id, admin.role, admin.email, signFn);

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(refreshToken: string, verifyFn: (token: string) => Promise<Record<string, unknown>>): Promise<void> {
    try {
      const payload = await verifyFn(refreshToken);
      if (payload.type === 'refresh' && typeof payload.jti === 'string') {
        await redis.del(refreshKey(payload.jti));
        if (typeof payload.sub === 'string') {
          await untrackAdminRefreshToken(payload.sub, payload.jti);
        }
      }
    } catch {
      // Token inválido — nada a revogar
    }
  }

  async getMe(adminId: string): Promise<{ id: string; email: string; role: string; isActive: boolean; lastLoginAt: Date | null }> {
    const admin = await adminPrisma.adminUser.findUnique({
      where: { id: adminId },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true },
    });

    if (!admin) {
      throw Object.assign(new Error('Admin não encontrado'), { statusCode: 404 });
    }

    return admin;
  }

  /**
   * Envia um codigo de recuperacao para o admin ativo com esse e-mail. Os limites
   * de envio sao aplicados antes da busca, entao a resposta nao revela se o
   * e-mail pertence a um admin.
   */
  async requestPasswordReset(email: string): Promise<RequestPasswordResetResult> {
    const reservation = await reserveResetCodeSend(email);
    if (!('ok' in reservation)) return reservation;

    const accepted = { accepted: true as const, resendAvailableIn: RESET_RESEND_COOLDOWN_SECONDS };
    const admin = await adminPrisma.adminUser.findUnique({ where: { email: email.trim() } });
    if (!admin || !admin.isActive) return accepted;

    const stored = await storeResetCode(email, admin.id);
    if ('unavailable' in stored) return stored;

    await notificationServiceClient.sendTransactionalEmail({
      recipient: admin.email,
      templateKey: 'password-reset-code',
      templateData: {
        displayName: admin.email.split('@')[0],
        code: stored.code,
        expiresInMinutes: RESET_CODE_TTL_SECONDS / 60,
        product: PRODUCT,
      },
      subject: `Seu codigo de recuperacao de senha - ${PRODUCT}`,
      fallbackBody: `Seu codigo de recuperacao de senha e ${stored.code}. Ele e valido por 30 minutos.`,
      idempotencyKey: `password-reset:${admin.id}:${randomUUID()}`,
    });

    return accepted;
  }

  /** Troca a senha com o codigo, encerra todas as sessoes e avisa por e-mail. */
  async resetPasswordWithCode(
    email: string,
    code: string,
    newPassword: string,
    ipAddress?: string,
  ): Promise<ResetPasswordResult> {
    const consumed = await consumeResetCode(email, code);
    if ('unavailable' in consumed) return consumed;
    if ('invalid' in consumed) return { invalidCode: true };

    const admin = await adminPrisma.adminUser.findUnique({ where: { id: consumed.subjectId } });
    if (!admin || !admin.isActive) return { invalidCode: true };

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await adminPrisma.adminUser.update({ where: { id: admin.id }, data: { passwordHash } });

    let sessionsRevoked = true;
    try {
      await revokeAllAdminSessions(admin.id);
    } catch (error) {
      sessionsRevoked = false;
      if (env.NODE_ENV !== 'test') {
        console.error('[admin-auth] Falha ao encerrar sessoes apos recuperacao de senha:', error instanceof Error ? error.message : String(error));
      }
    }

    await logAdminAction({
      adminId: admin.id,
      action: 'auth.password_recovered',
      targetType: 'AdminUser',
      targetId: admin.id,
      payload: { sessionsRevoked },
      ipAddress,
    });

    await notificationServiceClient.sendTransactionalEmail({
      recipient: admin.email,
      templateKey: 'password-changed',
      templateData: {
        displayName: admin.email.split('@')[0],
        changedAt: new Date().toISOString(),
        product: PRODUCT,
      },
      subject: `Sua senha foi alterada - ${PRODUCT}`,
      fallbackBody: 'A senha da sua conta FinWise Admin foi alterada. Se nao foi voce, entre no sistema e altere sua senha.',
      idempotencyKey: `password-changed:${admin.id}:${randomUUID()}`,
    });

    return { ok: true };
  }

  private async issueRefreshToken(
    adminId: string,
    role: string,
    email: string,
    signFn: (payload: Record<string, unknown>, opts?: { expiresIn: string }) => Promise<string>,
  ): Promise<string> {
    const jti = randomUUID();
    const ttlDays = env.ADMIN_REFRESH_TOKEN_TTL_DAYS;
    const ttlSeconds = ttlDays * 24 * 60 * 60;

    const refreshToken = await signFn(
      // `aud` proprio: o verifyAdminJWT recusa este token como Bearer (ADM-01).
      { sub: adminId, role, email, type: 'refresh', aud: ADMIN_REFRESH_AUDIENCE, jti },
      { expiresIn: `${ttlDays}d` },
    );

    await redis.set(
      refreshKey(jti),
      JSON.stringify({ adminId, role, email }),
      'EX',
      ttlSeconds,
    );
    await trackAdminRefreshToken(adminId, jti, ttlSeconds);

    return refreshToken;
  }
}

export const adminAuthService = new AdminAuthService();
