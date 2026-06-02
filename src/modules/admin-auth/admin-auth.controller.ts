import { FastifyRequest, FastifyReply } from 'fastify';
import { adminAuthService } from './admin-auth.service';
import { LoginInput } from './admin-auth.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/admin/auth',
  maxAge: 7 * 24 * 60 * 60,
};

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

    reply.setCookie('admin_refresh_token', result.refreshToken, COOKIE_OPTIONS);
    reply.status(200).send({ accessToken: result.accessToken, admin: result.admin });
  }

  async refresh(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const refreshToken = request.cookies['admin_refresh_token'];
    if (!refreshToken) {
      reply.status(401).send({ message: 'Refresh token não encontrado.' });
      return;
    }

    const result = await adminAuthService.refresh(
      refreshToken,
      (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
      (token) => request.server.jwt.verify(token),
    );

    reply.setCookie('admin_refresh_token', result.refreshToken, COOKIE_OPTIONS);
    reply.status(200).send({ accessToken: result.accessToken });
  }

  async getMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminAuthService.getMe(sub);
    reply.status(200).send(admin);
  }

  async logout(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const refreshToken = request.cookies['admin_refresh_token'];
    if (refreshToken) {
      await adminAuthService.logout(refreshToken, (token) => request.server.jwt.verify(token));
    }
    reply.clearCookie('admin_refresh_token', { path: COOKIE_OPTIONS.path });
    reply.status(200).send({ message: 'Logout realizado' });
  }
}

export const adminAuthController = new AdminAuthController();
