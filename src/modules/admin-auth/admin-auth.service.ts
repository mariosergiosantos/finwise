import bcrypt from 'bcrypt';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';

export class AdminAuthService {
  async login(
    email: string,
    password: string,
    signFn: (payload: Record<string, unknown>) => Promise<string>,
    ipAddress?: string,
  ): Promise<{ accessToken: string; admin: { id: string; email: string; role: string } }> {
    const admin = await adminPrisma.adminUser.findUnique({ where: { email } });

    if (!admin || !admin.isActive) {
      throw Object.assign(new Error('Credenciais inválidas'), { statusCode: 401 });
    }

    const passwordMatch = await bcrypt.compare(password, admin.passwordHash);
    if (!passwordMatch) {
      throw Object.assign(new Error('Credenciais inválidas'), { statusCode: 401 });
    }

    await adminPrisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = await signFn({
      sub: admin.id,
      role: admin.role,
      email: admin.email,
    });

    await logAdminAction({
      adminId: admin.id,
      action: 'auth.login',
      targetType: 'AdminUser',
      targetId: admin.id,
      ipAddress,
    });

    return {
      accessToken,
      admin: { id: admin.id, email: admin.email, role: admin.role },
    };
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
}

export const adminAuthService = new AdminAuthService();
