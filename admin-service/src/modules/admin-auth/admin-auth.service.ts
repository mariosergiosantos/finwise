import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { redis } from '../../lib/redis';
import { env } from '../../config/env';

function refreshKey(jti: string): string {
  return `admin:refresh:${jti}`;
}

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
      { sub: adminId, role, email, type: 'refresh', jti },
      { expiresIn: `${ttlDays}d` },
    );

    await redis.set(
      refreshKey(jti),
      JSON.stringify({ adminId, role, email }),
      'EX',
      ttlSeconds,
    );

    return refreshToken;
  }
}

export const adminAuthService = new AdminAuthService();
