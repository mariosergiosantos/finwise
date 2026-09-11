import '@fastify/jwt';
import { AdminJwtPayload, AdminRole } from '../middlewares/verify-admin-jwt';

declare module 'fastify' {
  interface FastifyRequest {
    jwtVerify(): Promise<void>;
    user: AdminJwtPayload;
  }
  interface FastifyReply {
    jwtSign(
      payload: { sub: string; role: AdminRole; email: string },
      options?: { expiresIn?: string },
    ): Promise<string>;
  }
}
