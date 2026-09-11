import { env } from '../config/env';
import { performDualWrite } from './dual-write';

export interface SyncedInvestment {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  amount: number;
  currentValue: number;
  startDate: Date;
  endDate: Date | null;
  rate: number | null;
  rateType: string | null;
  status: string;
  description: string | null;
}

export interface SyncedFinancing {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  totalAmount: number;
  outstandingAmount: number;
  monthlyPayment: number;
  interestRate: number | null;
  installmentsTotal: number;
  installmentsPaid: number;
  startDate: Date;
  endDate: Date | null;
  status: string;
  description: string | null;
}

export interface SyncedInstitution {
  id: string;
  userId: string;
  name: string;
  sigla: string;
  color: string;
}

export interface SyncedInstitutionProduct {
  id: string;
  institutionId: string;
  type: string;
  nickname: string | null;
}

class WealthServiceSyncClient {
  async syncInvestment(payload: SyncedInvestment): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/investments/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteInvestment(id: string): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/investments/${id}`,
      method: 'DELETE',
    });
  }

  async syncFinancing(payload: SyncedFinancing): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/financings/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteFinancing(id: string): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/financings/${id}`,
      method: 'DELETE',
    });
  }

  async syncInstitution(payload: SyncedInstitution): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/institutions/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteInstitution(id: string): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/institutions/${id}`,
      method: 'DELETE',
    });
  }

  async syncInstitutionProduct(payload: SyncedInstitutionProduct): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/institutions/${payload.institutionId}/products/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteInstitutionProduct(institutionId: string, productId: string): Promise<void> {
    await performDualWrite({
      service: 'wealth-service',
      baseUrl: env.WEALTH_SERVICE_URL,
      path: `/internal/sync/institutions/${institutionId}/products/${productId}`,
      method: 'DELETE',
    });
  }
}

export const wealthServiceSyncClient = new WealthServiceSyncClient();
