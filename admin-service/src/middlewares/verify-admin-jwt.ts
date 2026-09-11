import { FastifyRequest, FastifyReply } from 'fastify';

export type AdminRole = 'SUPERADMIN' | 'SUPPORT';

export interface AdminJwtPayload {
  sub: string;
  role: AdminRole;
  email: string;
}

/**
 * Middleware que valida JWT de admin.
 *
 * IMPORTANTE: Este middleware usa ADMIN_JWT_SECRET (diferente de JWT_SECRET do portal).
 * Um token de usuário final NÃO é aceito aqui — payloads sem o campo `role` são rejeitados.
 */
export async function verifyAdminJWT(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    await request.jwtVerify();
    const decoded = request.user as AdminJwtPayload;

    if (!decoded.role || !['SUPERADMIN', 'SUPPORT'].includes(decoded.role)) {
      return reply.status(403).send({ message: 'Acesso negado: role de admin inválido' });
    }
  } catch {
    return reply.status(401).send({ message: 'Token de admin inválido ou expirado' });
  }
}

/**
 * Middleware que exige role SUPERADMIN.
 * Use em endpoints destrutivos: override de plano, remoção de cupom, etc.
 */
export async function requireSuperAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const admin = request.user as AdminJwtPayload;
  if (admin?.role !== 'SUPERADMIN') {
    return reply.status(403).send({ message: 'Acesso negado: requer role SUPERADMIN' });
  }
}
