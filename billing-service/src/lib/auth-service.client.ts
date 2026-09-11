import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

type InternalUserSnapshot = {
  id: string;
  email: string;
  deletedAt: string | null;
  purgeScheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InternalNotificationPreferences = {
  phoneNumber: string | null;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
};

export async function getInternalUserByEmail(email: string): Promise<InternalUserSnapshot | null> {
  const url = new URL('/internal/users/by-email', env.AUTH_SERVICE_URL);
  url.searchParams.set('email', email);

  const response = await fetch(url, {
    headers: {
      'x-service-token': signInternalToken('auth-service'),
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Auth service lookup failed with status ${response.status}`);
  }

  return response.json() as Promise<InternalUserSnapshot>;
}

export async function getInternalNotificationPreferences(
  userId: string,
): Promise<InternalNotificationPreferences | null> {
  const url = new URL(`/internal/users/${userId}/notification-preferences`, env.AUTH_SERVICE_URL);

  const response = await fetch(url, {
    headers: {
      'x-service-token': signInternalToken('auth-service'),
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Auth service lookup failed with status ${response.status}`);
  }

  const payload = await response.json() as {
    userId: string;
    notificationPreferences: InternalNotificationPreferences;
  };

  return payload.notificationPreferences;
}

export async function getInternalUserById(userId: string): Promise<InternalUserSnapshot | null> {
  const url = new URL(`/internal/users/${userId}`, env.AUTH_SERVICE_URL);

  const response = await fetch(url, {
    headers: {
      'x-service-token': signInternalToken('auth-service'),
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Auth service lookup failed with status ${response.status}`);
  }

  return response.json() as Promise<InternalUserSnapshot>;
}
