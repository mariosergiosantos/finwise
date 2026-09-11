import { env } from '../config/env';
import { performDualWrite } from './dual-write';

export interface SyncedUserSubscription {
  userId: string;
  planId: string;
  status: string;
  trialEndsAt: Date | null;
  hadTrial: boolean;
}

export interface SyncedFamilyGroup {
  ownerId: string;
  maxMembers: number;
}

export interface SyncedFamilyMember {
  id: string;
  familyGroupId: string;
  userId: string;
  status: string;
  invitedAt?: Date | null;
  joinedAt?: Date | null;
}

class BillingServiceSyncClient {
  async syncUserSubscription(payload: SyncedUserSubscription): Promise<void> {
    await performDualWrite({
      service: 'billing-service',
      baseUrl: env.BILLING_SERVICE_URL,
      path: `/internal/sync/user-subscriptions/${payload.userId}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncFamilyGroup(payload: SyncedFamilyGroup): Promise<void> {
    await performDualWrite({
      service: 'billing-service',
      baseUrl: env.BILLING_SERVICE_URL,
      path: `/internal/sync/family-groups/${payload.ownerId}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncFamilyMember(payload: SyncedFamilyMember): Promise<void> {
    await performDualWrite({
      service: 'billing-service',
      baseUrl: env.BILLING_SERVICE_URL,
      path: `/internal/sync/family-members/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }
}

export const billingServiceSyncClient = new BillingServiceSyncClient();
