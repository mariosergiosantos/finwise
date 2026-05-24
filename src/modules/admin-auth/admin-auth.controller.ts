import { FastifyRequest, FastifyReply } from 'fastify';
import { adminAuthService } from './admin-auth.service';
import { LoginInput } from './admin-auth.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

export class AdminAuthController {
  async login(
    request: FastifyRequest<{ Body: LoginInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { email, password } = request.body;
    const ipAddress = request.ip ?? undefined;

    const result = await adminAuthService.login(
      email,
      password,
      (payload) => reply.jwtSign(payload, { expiresIn: '8h' }),
      ipAddress,
    );

    reply.status(200).send(result);
  }

  async getMe(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminAuthService.getMe(sub);
    reply.status(200).send(admin);
  }

  async logout(
    _request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    // Logout stateless: o cliente descarta o token.
    // Na Fase 2 podemos adicionar uma blocklist no Redis se necessário.
    reply.status(200).send({ message: 'Logout realizado' });
  }
}

export const adminAuthController = new AdminAuthController();
