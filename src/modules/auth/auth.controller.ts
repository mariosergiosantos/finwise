import type { FastifyReply, FastifyRequest } from 'fastify';
import { authService } from './auth.service';
import {
  changePasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  updateCurrentPlanSchema,
  updateMeSchema,
} from './auth.schema';

async function signAccessToken(reply: FastifyReply, userId: string, email: string) {
  const claims = await authService.buildAccessTokenClaims(userId, email);
  return reply.jwtSign(claims);
}

export class AuthController {
  static async register(
    request: FastifyRequest<{ Body: typeof registerSchema._output }>,
    reply: FastifyReply,
  ) {
    const data = registerSchema.parse(request.body);
    request.log.debug({ email: data.email }, 'Registration attempt');

    const result = await authService.registerUser(data);

    if ('alreadyExists' in result) {
      return reply.status(400).send({ message: 'User already exists.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    request.log.info({ userId: result.userId, email: data.email }, 'User registered successfully');

    return reply.status(201).send({
      userId: result.userId,
      token,
      refreshToken: result.refreshToken,
      message: 'Registration successful',
    });
  }

  static async login(
    request: FastifyRequest<{ Body: typeof loginSchema._output }>,
    reply: FastifyReply,
  ) {
    const { email, password } = loginSchema.parse(request.body);
    request.log.debug({ email }, 'Login attempt');

    const result = await authService.loginUser(email, password);

    if ('invalidCredentials' in result || 'accountDeleted' in result) {
      request.log.warn({ email }, 'Login failed');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    request.log.info({ userId: result.userId, email }, 'User authenticated successfully');

    return reply.status(200).send({ token, refreshToken: result.refreshToken });
  }

  static async refresh(
    request: FastifyRequest<{ Body: typeof refreshSchema._output }>,
    reply: FastifyReply,
  ) {
    const { refreshToken } = refreshSchema.parse(request.body);
    const result = await authService.refreshTokens(refreshToken);

    if ('invalidToken' in result) {
      request.log.warn('Refresh token invalido, revogado ou expirado');
      return reply.status(401).send({ message: 'Invalid or expired refresh token.' });
    }

    if ('userNotFound' in result) {
      return reply.status(401).send({ message: 'User not found.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    request.log.info({ userId: result.userId }, 'Token renovado com sucesso');

    return reply.status(200).send({ token, refreshToken: result.newRefreshToken });
  }

  static async logout(
    request: FastifyRequest<{ Body: typeof logoutSchema._output }>,
    reply: FastifyReply,
  ) {
    const { refreshToken } = logoutSchema.parse(request.body);
    await authService.revokeRefreshToken(refreshToken);
    return reply.status(204).send();
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const userResponse = await authService.getMe(userId);

    if (!userResponse) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(userResponse);
  }

  static async updateMe(
    request: FastifyRequest<{ Body: typeof updateMeSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const data = updateMeSchema.parse(request.body);
    const user = await authService.updateProfile(userId, data.displayName);
    return reply.send(user);
  }

  static async changePassword(
    request: FastifyRequest<{ Body: typeof changePasswordSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);
    const result = await authService.changePassword(userId, currentPassword, newPassword);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    if ('wrongPassword' in result) {
      return reply.status(400).send({ message: 'Senha atual incorreta.' });
    }

    return reply.status(204).send();
  }

  static async updateCurrentPlan(
    request: FastifyRequest<{ Body: typeof updateCurrentPlanSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { planType } = updateCurrentPlanSchema.parse(request.body);
    const result = await authService.updateCurrentPlan(userId, planType);

    if ('planNotFound' in result) {
      return reply.status(404).send({ message: 'Plano nao encontrado.' });
    }

    if ('userNotFound' in result) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(result.userResponse);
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
      return reply.status(400).send({ message: 'Tipo de arquivo nao suportado. Use JPEG, PNG, GIF ou WebP.' });
    }

    if ('tooLarge' in result) {
      return reply.status(400).send({ message: 'Arquivo muito grande. Maximo 2 MB.' });
    }

    return reply.send({ avatarUrl: result.avatarUrl });
  }
}
