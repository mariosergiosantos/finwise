import { env } from '../config/env';
import { performDualWrite } from './dual-write';

export interface SyncedAuthUser {
  id: string;
  email: string;
  password: string;
  termsAcceptedAt: Date | null;
  termsVersion: string | null;
  deletedAt: Date | null;
  purgeScheduledAt: Date | null;
}

export interface SyncedProfile {
  userId: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}

export interface SyncedRefreshToken {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revoked: boolean;
}

export interface SyncedConsent {
  userId: string;
  cookiesFunctional: boolean;
  cookiesAnalytics: boolean;
  marketingEmails: boolean;
  aiProcessing: boolean;
}

export interface SyncedConsentLog {
  id: string;
  userId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface SyncedDataExportRequest {
  id: string;
  userId: string;
  status: string;
  filePath: string | null;
  downloadUrl: string | null;
  expiresAt: Date | null;
  error: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

class AuthServiceSyncClient {
  async syncUser(payload: SyncedAuthUser): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: `/internal/sync/users/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncProfile(payload: SyncedProfile): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: `/internal/sync/profiles/${payload.userId}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncRefreshToken(payload: SyncedRefreshToken): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: `/internal/sync/refresh-tokens/${payload.tokenHash}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncConsent(payload: SyncedConsent): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: `/internal/sync/consents/${payload.userId}`,
      method: 'PUT',
      body: payload,
    });
  }

  async bulkSyncConsentLogs(payload: { logs: SyncedConsentLog[] }): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: '/internal/sync/consent-logs/bulk',
      method: 'POST',
      body: payload,
    });
  }

  async syncDataExportRequest(payload: SyncedDataExportRequest): Promise<void> {
    await performDualWrite({
      service: 'auth-service',
      baseUrl: env.AUTH_SERVICE_URL,
      path: `/internal/sync/data-export-requests/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }
}

export const authServiceSyncClient = new AuthServiceSyncClient();
