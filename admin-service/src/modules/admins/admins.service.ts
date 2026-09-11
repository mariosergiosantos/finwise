import bcrypt from 'bcrypt';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { CreateAdminInput, UpdateAdminInput, ResetPasswordInput } from './admins.schema';

const BCRYPT_ROUNDS = 12;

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
    await this.getAdmin(id);

    if (id === actorAdminId) {
      if (data.isActive === false) {
        throw Object.assign(new Error('Você não pode desativar sua própria conta'), { statusCode: 422 });
      }
      if (data.role === 'SUPPORT') {
        throw Object.assign(new Error('Você não pode rebaixar sua própria role'), { statusCode: 422 });
      }
    }

    const updated = await adminPrisma.adminUser.update({
      where: { id },
      data: {
        ...(data.role !== undefined && { role: data.role }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    });

    await logAdminAction({
      adminId: actorAdminId,
      action: 'admin.updated',
      targetType: 'AdminUser',
      targetId: id,
      payload: data as Record<string, unknown>,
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

    await logAdminAction({
      adminId: actorAdminId,
      action: 'admin.password_reset',
      targetType: 'AdminUser',
      targetId: id,
      ipAddress,
    });
  }
}

export const adminsService = new AdminsService();
