import { env } from '../config/env';
import { getLogContext } from './logger-instance';

interface InternalUser {
  id: string;
  email: string;
  deletedAt: string | null;
}

export async function resolveUserIdFromEmail(email: string): Promise<string | null> {
  const url = new URL('/internal/users/by-email', env.AUTH_SERVICE_URL);
  url.searchParams.set('email', email);

  const res = await fetch(url, {
    headers: {
      'x-service-token': env.SERVICE_TOKEN,
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Auth service lookup failed: ${res.status}`);

  const user = await res.json() as InternalUser;
  return user.deletedAt ? null : user.id;
}
