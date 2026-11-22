import type { FastifyReply, FastifyRequest } from 'fastify';
import { authService } from './auth.service';
import { isLoginLocked, registerLoginFailure, clearLoginFailures } from '../../lib/login-lockout';
import type {
  changePasswordSchema,
  confirmEmailSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  registerSchema,
  updateMeSchema,
} from './auth.schema';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/auth',
  maxAge: 7 * 24 * 60 * 60, // 7 dias — alinhado ao TTL em auth.service.ts
};

async function signAccessToken(reply: FastifyReply, userId: string, email: string) {
  const claims = await authService.buildAccessTokenClaims(userId, email);
  return reply.jwtSign(claims);
}

export class AuthController {
  static async register(
    request: FastifyRequest<{ Body: typeof registerSchema._output }>,
    reply: FastifyReply,
  ) {
    const data = request.body;
    request.log.debug({ email: data.email }, 'Registration attempt');

    const result = await authService.registerUser(data);

    if ('alreadyExists' in result) {
      return reply.status(400).send({ message: 'Já existe uma conta com este e-mail.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.refreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId, email: data.email }, 'User registered successfully');

    return reply.status(201).send({
      userId: result.userId,
      token,
      message: 'Registration successful',
    });
  }

  static async login(
    request: FastifyRequest<{ Body: typeof loginSchema._output }>,
    reply: FastifyReply,
  ) {
    const { email, password } = request.body;
    const normalizedEmail = email.trim().toLowerCase();
    request.log.debug({ email }, 'Login attempt');

    // Achado 13 (pentest 2026-09-26): o rate limit de /auth/login e por IP; sem
    // um contador por conta, um invasor distribuido (varios IPs) tenta senhas
    // ilimitadas contra o mesmo e-mail. A trava por conta e checada antes de
    // tocar no banco/bcrypt.
    const lockedForSeconds = await isLoginLocked(normalizedEmail);
    if (lockedForSeconds !== null) {
      request.log.warn({ email }, 'Login blocked by account lockout');
      reply.header('Retry-After', String(lockedForSeconds));
      return reply.status(429).send({ message: 'Muitas tentativas. Tente novamente mais tarde.' });
    }

    const result = await authService.loginUser(email, password);

    if ('invalidCredentials' in result || 'accountDeleted' in result) {
      await registerLoginFailure(normalizedEmail);
      request.log.warn({ email }, 'Login failed');
      return reply.status(400).send({ message: 'E-mail ou senha incorretos.' });
    }

    await clearLoginFailures(normalizedEmail);
    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.refreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId, email }, 'User authenticated successfully');

    return reply.status(200).send({ token });
  }

  static async refresh(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken = request.cookies['refresh_token'];
    if (!refreshToken) {
      request.log.warn('Tentativa de refresh sem cookie');
      return reply.status(401).send({ message: 'Refresh token não encontrado.' });
    }

    const result = await authService.refreshTokens(refreshToken);

    if ('invalidToken' in result) {
      request.log.warn('Refresh token invalido, revogado ou expirado');
      return reply.status(401).send({ message: 'Sessão inválida ou expirada. Entre novamente.' });
    }

    if ('userNotFound' in result) {
      return reply.status(401).send({ message: 'Usuário não encontrado.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.newRefreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId }, 'Token renovado com sucesso');

    return reply.status(200).send({ token });
  }

  static async logout(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken = request.cookies['refresh_token'];
    if (refreshToken) {
      await authService.revokeRefreshToken(refreshToken);
    }
    reply.clearCookie('refresh_token', { path: COOKIE_OPTIONS.path });
    return reply.status(204).send();
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const userResponse = await authService.getMe(userId);

    if (!userResponse) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    return reply.send(userResponse);
  }

  static async updateMe(
    request: FastifyRequest<{ Body: typeof updateMeSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const data = request.body;
    const user = await authService.updateProfile(userId, data.displayName);
    return reply.send(user);
  }

  static async changePassword(
    request: FastifyRequest<{ Body: typeof changePasswordSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { currentPassword, newPassword } = request.body;
    const result = await authService.changePassword(userId, currentPassword, newPassword);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    if ('wrongPassword' in result) {
      return reply.status(400).send({ message: 'Senha atual incorreta.' });
    }

    // As outras sessoes foram revogadas; esta segue com o refresh novo.
    reply.setCookie('refresh_token', result.refreshToken, COOKIE_OPTIONS);
    return reply.status(204).send();
  }

  static async forgotPassword(
    request: FastifyRequest<{ Body: typeof forgotPasswordSchema._output }>,
    reply: FastifyReply,
  ) {
    const result = await authService.requestPasswordReset(request.body.email);

    if ('unavailable' in result) {
      return reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
    }

    if ('limited' in result) {
      reply.header('Retry-After', String(result.retryAfter));
      const message = result.reason === 'hourly_limit'
        ? 'Limite de 5 códigos por hora atingido. Tente novamente mais tarde.'
        : 'Aguarde para solicitar um novo código.';
      return reply.status(429).send({ message, reason: result.reason, retryAfter: result.retryAfter });
    }

    return reply.status(202).send({
      message: 'Se o e-mail estiver cadastrado, enviaremos um código de recuperação.',
      resendAvailableIn: result.resendAvailableIn,
    });
  }

  static async resetPassword(
    request: FastifyRequest<{ Body: typeof resetPasswordSchema._output }>,
    reply: FastifyReply,
  ) {
    const { email, code, newPassword } = request.body;
    const result = await authService.resetPasswordWithCode(email, code, newPassword);

    if ('unavailable' in result) {
      return reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
    }

    // 400 (nunca 401): o frontend trata 401 como sessao expirada.
    if ('invalidCode' in result) {
      return reply.status(400).send({ message: 'Código inválido ou expirado.' });
    }

    request.log.info('Password reset via recovery code');
    return reply.status(204).send();
  }

  static async uploadAvatar(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const file = await request.file();

    if (!file) {
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    const buffer = await file.toBuffer();
    const result = await authService.uploadAvatar(userId, file.mimetype, buffer);

    if ('invalidType' in result) {
      return reply.status(400).send({ message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.' });
    }

    if ('tooLarge' in result) {
      return reply.status(400).send({ message: 'Arquivo muito grande. Maximo 2 MB.' });
    }

    return reply.send({ avatarUrl: result.avatarUrl });
  }

  static async sendEmailVerification(request: FastifyRequest, reply: FastifyReply) {
    const result = await authService.sendEmailVerification((request.user as { sub: string }).sub);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    if ('unavailable' in result) {
      return reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
    }

    if ('alreadyVerified' in result) {
      return reply.status(200).send({ message: 'E-mail ja confirmado.', emailVerified: true });
    }

    if ('limited' in result) {
      reply.header('Retry-After', String(result.retryAfter));
      const message = result.reason === 'hourly_limit'
        ? 'Limite de 5 códigos por hora atingido. Tente novamente mais tarde.'
        : 'Aguarde para solicitar um novo código.';
      return reply.status(429).send({ message, reason: result.reason, retryAfter: result.retryAfter });
    }

    return reply.status(202).send({
      message: 'Enviamos um código de confirmação para o seu e-mail.',
      resendAvailableIn: result.resendAvailableIn,
    });
  }

  static async confirmEmailVerification(
    request: FastifyRequest<{ Body: typeof confirmEmailSchema._output }>,
    reply: FastifyReply,
  ) {
    const result = await authService.confirmEmailVerification((request.user as { sub: string }).sub, request.body.code);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    if ('unavailable' in result) {
      return reply.status(503).send({ message: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
    }

    // 400 (nunca 401): o frontend trata 401 como sessao expirada.
    if ('invalidCode' in result) {
      return reply.status(400).send({ message: 'Código inválido ou expirado.' });
    }

    return reply.status(200).send({ message: 'E-mail confirmado.', emailVerified: true });
  }
}
