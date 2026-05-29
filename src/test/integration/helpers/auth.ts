import type { FastifyInstance } from 'fastify';

let counter = 0;

export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}+${Date.now()}-${counter}@integration.test`;
}

export type RegisteredUser = {
  userId: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
};

export async function registerUser(
  app: FastifyInstance,
  overrides: Partial<{ email: string; password: string }> = {},
): Promise<RegisteredUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? 'senha-integração-123';

  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email,
      password,
      currency: 'BRL',
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: 'v1',
    },
  });

  if (response.statusCode !== 201) {
    throw new Error(`registerUser falhou: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { userId: string; token: string; refreshToken: string };
  return { userId: body.userId, email, password, token: body.token, refreshToken: body.refreshToken };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
