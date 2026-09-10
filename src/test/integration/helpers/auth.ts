import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma-admin';

let counter = 0;

export type AdminRole = 'SUPERADMIN' | 'SUPPORT';

export function uniqueEmail(prefix = 'admin'): string {
  counter += 1;
  return `${prefix}+${Date.now()}-${counter}@integration.test`;
}

export type SeededAdmin = {
  id: string;
  email: string;
  password: string;
  role: AdminRole;
};

/**
 * Cria um AdminUser diretamente no banco com senha hasheada (bcrypt),
 * exatamente como o admins.service faz.
 */
export async function seedAdmin(
  prisma: PrismaClient,
  overrides: Partial<{ email: string; password: string; role: AdminRole; isActive: boolean }> = {},
): Promise<SeededAdmin> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? 'senha-admin-integração-123';
  const role = overrides.role ?? 'SUPERADMIN';
  const passwordHash = await bcrypt.hash(password, 4);

  const admin = await prisma.adminUser.create({
    data: {
      email,
      passwordHash,
      role,
      isActive: overrides.isActive ?? true,
    },
    select: { id: true, email: true, role: true },
  });

  return { id: admin.id, email: admin.email, password, role: admin.role as AdminRole };
}

export type LoggedInAdmin = SeededAdmin & {
  accessToken: string;
  refreshTokenCookie: string;
};

/**
 * Faz login real via POST /admin/auth/login e devolve os tokens emitidos.
 * O refresh token e emitido via cookie HttpOnly (admin_refresh_token), nao no body.
 */
export async function loginAdmin(
  app: FastifyInstance,
  admin: SeededAdmin,
): Promise<LoggedInAdmin> {
  const response = await app.inject({
    method: 'POST',
    url: '/admin/auth/login',
    payload: { email: admin.email, password: admin.password },
  });

  if (response.statusCode !== 200) {
    throw new Error(`loginAdmin falhou: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { accessToken: string };
  const setCookieHeader = response.headers['set-cookie'];
  const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : (setCookieHeader ?? '');
  const match = cookieStr.match(/admin_refresh_token=([^;]+)/);
  const refreshTokenCookie = match?.[1] ?? '';

  return { ...admin, accessToken: body.accessToken, refreshTokenCookie };
}

/**
 * Atalho: cria um admin e ja retorna logado.
 */
export async function seedAndLoginAdmin(
  app: FastifyInstance,
  prisma: PrismaClient,
  overrides: Partial<{ email: string; password: string; role: AdminRole }> = {},
): Promise<LoggedInAdmin> {
  const admin = await seedAdmin(prisma, overrides);
  return loginAdmin(app, admin);
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
