import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { WIREMOCK_URL } from './runtime';
import { proFeatures, stubBillingFeatures } from './wiremock';

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

export type FakeUser = {
  userId: string;
  token: string;
};

/**
 * wealth-service nao tem cadastro proprio: a identidade vem do auth-service via
 * JWT. Aqui forjamos um JWT valido (assinado com o JWT_SECRET do app) cujo claim
 * `sub` e o que o middleware verifyJWT projeta em `request.user.sub`.
 */
export function makeUser(
  app: FastifyInstance,
  overrides: Partial<{ userId: string }> = {},
): FakeUser {
  const userId = overrides.userId ?? randomUUID();
  const token = (app as any).jwt.sign({ sub: userId });
  return { userId, token };
}

/**
 * Usuario com plano PRO no billing (WireMock). O gate de patrimonio consulta
 * `GET /internal/subscriptions/:userId/features` a cada requisicao, entao todo
 * usuario que precisa acessar investimentos, financiamentos ou instituicoes nasce aqui.
 */
export async function makeProUser(
  app: FastifyInstance,
  overrides: Partial<{ userId: string }> = {},
): Promise<FakeUser> {
  const user = makeUser(app, overrides);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'PRO');
  return user;
}
