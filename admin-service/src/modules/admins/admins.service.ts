import bcrypt from 'bcrypt';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { revokeAllAdminSessions } from '../../lib/admin-session-revocation';
import { env } from '../../config/env';
import { CreateAdminInput, UpdateAdminInput, ResetPasswordInput } from './admins.schema';

const BCRYPT_ROUNDS = 12;

/** Chave do pg_advisory_xact_lock que serializa remocoes de SUPERADMIN ativo. */
const SUPERADMIN_CHANGE_LOCK_KEY = 4_001_001;

type AdminTransaction = Pick<typeof adminPrisma, 'adminUser'>;

export class AdminsService {
  async listAdmins() {
    return adminPrisma.adminUser.findMany({
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getAdmin(id: string) {
    const admin = await adminPrisma.adminUser.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    });

    if (!admin) {
      throw Object.assign(new Error('Administrador não encontrado'), { statusCode: 404 });
    }

    return admin;
  }

  async createAdmin(data: CreateAdminInput, actorAdminId: string, ipAddress?: string) {
    const existing = await adminPrisma.adminUser.findUnique({ where: { email: data.email } });
    if (existing) {
      throw Object.assign(new Error('Email já cadastrado'), { statusCode: 409 });
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

    const admin = await adminPrisma.adminUser.create({
      data: { email: data.email, passwordHash, role: data.role },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    });

    await logAdminAction({
      adminId: actorAdminId,
      action: 'admin.created',
      targetType: 'AdminUser',
      targetId: admin.id,
      payload: { email: admin.email, role: admin.role },
      ipAddress,
    });

    return admin;
  }

  async updateAdmin(id: string, data: UpdateAdminInput, actorAdminId: string, ipAddress?: string) {
    const current = await this.getAdmin(id);
    const deactivating = data.isActive === false && current.isActive;
    const roleChanging = data.role !== undefined && data.role !== current.role;

    if (id === actorAdminId) {
      if (data.isActive === false) {
        throw Object.assign(new Error('Você não pode desativar sua própria conta'), { statusCode: 422 });
      }
      if (data.role === 'SUPPORT') {
        throw Object.assign(new Error('Você não pode rebaixar sua própria role'), { statusCode: 422 });
      }
    }

    const changes = {
      where: { id },
      data: {
        ...(data.role !== undefined && { role: data.role }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    };
    const removesSuperAdmin = current.role === 'SUPERADMIN' && current.isActive && (deactivating || roleChanging);

    const updated = removesSuperAdmin
      ? await adminPrisma.$transaction(async (tx) => {
        // Lock fixo antes do count: dois rebaixamentos simultaneos nao podem
        // contar 2 SUPERADMINs cada um e zerar o total (write skew).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPERADMIN_CHANGE_LOCK_KEY})`;
        await this.assertNotLastActiveSuperAdmin(tx);
        return tx.adminUser.update(changes);
      })
      : await adminPrisma.adminUser.update(changes);

    // ADM-02: o verifyAdminJWT confia no role do token; sem revogar, o token
    // antigo seguia valendo (com o role antigo) por ate 8h.
    const sessionsRevoked = deactivating || roleChanging ? await this.revokeSessions(id) : undefined;

    await logAdminAction({
      adminId: actorAdminId,
      action: 'admin.updated',
      targetType: 'AdminUser',
      targetId: id,
      payload: { ...data, ...(sessionsRevoked !== undefined && { sessionsRevoked }) },
      ipAddress,
    });

    return updated;
  }

  async resetPassword(id: string, data: ResetPasswordInput, actorAdminId: string, ipAddress?: string) {
    await this.getAdmin(id);

    const passwordHash = await bcrypt.hash(data.newPassword, BCRYPT_ROUNDS);

    await adminPrisma.adminUser.update({
      where: { id },
      data: { passwordHash },
    });

    const sessionsRevoked = await this.revokeSessions(id);

    await logAdminAction({
      adminId: actorAdminId,
      action: 'admin.password_reset',
      targetType: 'AdminUser',
      targetId: id,
      payload: { sessionsRevoked },
      ipAddress,
    });
  }

  private async assertNotLastActiveSuperAdmin(tx: AdminTransaction): Promise<void> {
    const activeSuperAdmins = await tx.adminUser.count({ where: { role: 'SUPERADMIN', isActive: true } });
    if (activeSuperAdmins <= 1) {
      throw Object.assign(
        new Error('Não é possível desativar ou rebaixar o último SUPERADMIN ativo'),
        { statusCode: 409 },
      );
    }
  }

  /**
   * Encerra as sessoes do admin. A mudanca ja foi salva, entao uma falha do
   * Redis nao desfaz nada: fica registrada na auditoria (mesmo trade-off da
   * recuperacao de senha em admin-auth.service.ts). O refresh tambem le role e
   * isActive do banco, entao o risco fica limitado ao access token de 8h.
   */
  private async revokeSessions(adminId: string): Promise<boolean> {
    try {
      await revokeAllAdminSessions(adminId);
      return true;
    } catch (error) {
      if (env.NODE_ENV !== 'test') {
        console.error('[admins] Falha ao encerrar sessoes do admin:', error instanceof Error ? error.message : String(error));
      }
      return false;
    }
  }
}

export const adminsService = new AdminsService();
