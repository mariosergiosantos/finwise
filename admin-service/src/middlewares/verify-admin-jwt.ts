import { FastifyRequest, FastifyReply } from 'fastify';
import { isAdminTokenRevoked } from '../lib/admin-session-revocation';

export type AdminRole = 'SUPERADMIN' | 'SUPPORT';

export interface AdminJwtPayload {
  sub: string;
  role: AdminRole;
  email: string;
  iat?: number;
  type?: string;
  aud?: string | string[];
}

/**
 * Audiencia exclusiva do refresh token de admin (ADM-01, auditoria QA 2026-11-21).
 * O refresh e assinado com o mesmo ADMIN_JWT_SECRET; sem distinguir o tipo, ele
 * valia como Bearer em qualquer rota por 30 dias, inclusive depois do logout.
 */
export const ADMIN_REFRESH_AUDIENCE = 'admin-refresh';

function isRefreshToken(payload: AdminJwtPayload): boolean {
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  // `type` cobre os refresh emitidos antes da audiencia existir.
  return payload.type === 'refresh' || audiences.includes(ADMIN_REFRESH_AUDIENCE);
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
  let decoded: AdminJwtPayload;
  try {
    await request.jwtVerify();
    decoded = request.user as AdminJwtPayload;
  } catch {
    return reply.status(401).send({ message: 'Token de admin inválido ou expirado' });
  }

  if (isRefreshToken(decoded)) {
    return reply.status(401).send({ message: 'Token de admin inválido ou expirado' });
  }

  if (!decoded.role || !['SUPERADMIN', 'SUPPORT'].includes(decoded.role)) {
    return reply.status(403).send({ message: 'Acesso negado: role de admin inválido' });
  }

  // Sessoes encerradas apos recuperacao de senha (ver admin-session-revocation.ts).
  if (await isAdminTokenRevoked(decoded.sub, decoded.iat)) {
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
