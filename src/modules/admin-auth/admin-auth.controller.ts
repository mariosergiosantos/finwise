import { FastifyRequest, FastifyReply } from 'fastify';
import { adminAuthService } from './admin-auth.service';
import { LoginInput, RefreshInput } from './admin-auth.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

export class AdminAuthController {
  async login(request: FastifyRequest<{ Body: LoginInput }>, reply: FastifyReply): Promise<void> {
    const { email, password } = request.body;
    const ipAddress = request.ip ?? undefined;

    const result = await adminAuthService.login(
      email,
      password,
      (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
      ipAddress,
    );

    reply.status(200).send(result);
  }

  async refresh(request: FastifyRequest<{ Body: RefreshInput }>, reply: FastifyReply): Promise<void> {
    const { refreshToken } = request.body;

    const result = await adminAuthService.refresh(
      refreshToken,
      (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
      (token) => request.server.jwt.verify(token),
    );

    reply.status(200).send(result);
  }

  async getMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminAuthService.getMe(sub);
    reply.status(200).send(admin);
  }

  async logout(request: FastifyRequest<{ Body: Partial<RefreshInput> }>, reply: FastifyReply): Promise<void> {
    const { refreshToken } = request.body ?? {};
    if (refreshToken) {
      await adminAuthService.logout(refreshToken, (token) => request.server.jwt.verify(token));
    }
    reply.status(200).send({ message: 'Logout realizado' });
  }
}

export const adminAuthController = new AdminAuthController();
