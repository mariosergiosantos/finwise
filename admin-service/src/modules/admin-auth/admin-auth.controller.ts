import { FastifyRequest, FastifyReply } from 'fastify';
import { adminAuthService, InvalidAdminCredentialsError } from './admin-auth.service';
import { ForgotPasswordInput, LoginInput, ResetPasswordInput } from './admin-auth.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';
import { env } from '../../config/env';
import { isAdminLoginLocked, registerAdminLoginFailure, clearAdminLoginFailures } from '../../lib/login-lockout';

/**
 * Achado 14a do pentest 2026-09-26: o `maxAge` do cookie de refresh estava
 * hardcoded em 7 dias, enquanto o TTL real do refresh token no Redis
 * (issueRefreshToken, admin-auth.service.ts) usa `ADMIN_REFRESH_TOKEN_TTL_DAYS`
 * (default 30). O cookie expirava antes do token no Redis, mas os dois podiam
 * divergir livremente em qualquer mudanca futura do env. Deriva-se o maxAge do
 * mesmo env em uma funcao (nao uma constante de modulo) para refletir o valor
 * atual do env a cada resposta.
 */
function cookieOptions(): {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin/auth',
    maxAge: env.ADMIN_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
  };
}

export class AdminAuthController {
  async login(request: FastifyRequest<{ Body: LoginInput }>, reply: FastifyReply): Promise<void> {
    const { email, password } = request.body;
    const ipAddress = request.ip ?? undefined;
    const normalizedEmail = email.trim().toLowerCase();

    // Achado 13 (pentest 2026-09-26): o rate limit de /admin/auth/login e por IP;
    // sem um contador por conta, um invasor distribuido (varios IPs) tenta senhas
    // ilimitadas contra a mesma conta de admin. A trava por conta e checada antes
    // de tocar no service (banco/bcrypt).
    const lockedForSeconds = await isAdminLoginLocked(normalizedEmail);
    if (lockedForSeconds !== null) {
      reply.header('Retry-After', String(lockedForSeconds));
      reply.status(429).send({ message: 'Muitas tentativas. Tente novamente mais tarde.' });
      return;
    }

    try {
      const result = await adminAuthService.login(
        email,
        password,
        (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
        ipAddress,
      );

      await clearAdminLoginFailures(normalizedEmail);
      reply.setCookie('admin_refresh_token', result.refreshToken, cookieOptions());
      reply.status(200).send({ accessToken: result.accessToken, admin: result.admin });
    } catch (error) {
      // Ruling P11: so conta para a trava por conta quando a credencial em si
      // era invalida — um erro de infra depois da senha correta (Prisma,
      // Redis, auditoria) nao deve travar a conta do admin.
      if (error instanceof InvalidAdminCredentialsError) {
        await registerAdminLoginFailure(normalizedEmail);
      }
      throw error;
    }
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

    reply.setCookie('admin_refresh_token', result.refreshToken, cookieOptions());
    reply.status(200).send({ accessToken: result.accessToken });
  }

  async forgotPassword(request: FastifyRequest<{ Body: ForgotPasswordInput }>, reply: FastifyReply): Promise<void> {
    const result = await adminAuthService.requestPasswordReset(request.body.email);

    if ('unavailable' in result) {
      reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
      return;
    }

    if ('limited' in result) {
      reply.header('Retry-After', String(result.retryAfter));
      const message = result.reason === 'hourly_limit'
        ? 'Limite de 5 códigos por hora atingido. Tente novamente mais tarde.'
        : 'Aguarde para solicitar um novo código.';
      reply.status(429).send({ message, reason: result.reason, retryAfter: result.retryAfter });
      return;
    }

    reply.status(202).send({
      message: 'Se o e-mail estiver cadastrado, enviaremos um código de recuperação.',
      resendAvailableIn: result.resendAvailableIn,
    });
  }

  async resetPassword(request: FastifyRequest<{ Body: ResetPasswordInput }>, reply: FastifyReply): Promise<void> {
    const { email, code, newPassword } = request.body;
    const result = await adminAuthService.resetPasswordWithCode(email, code, newPassword, request.ip ?? undefined);

    if ('unavailable' in result) {
      reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
      return;
    }

    // 400 (nunca 401): o admin-hub trata 401 como sessao expirada.
    if ('invalidCode' in result) {
      reply.status(400).send({ message: 'Código inválido ou expirado.' });
      return;
    }

    reply.status(204).send();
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
    reply.clearCookie('admin_refresh_token', { path: cookieOptions().path });
    reply.status(200).send({ message: 'Logout realizado' });
  }
}

export const adminAuthController = new AdminAuthController();
