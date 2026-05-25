import { env } from '../config/env';
import { performDualWrite } from './dual-write';

export interface SyncedCategory {
  id: string;
  userId: string | null;
  name: string;
  parentId: string | null;
  ruleType: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null;
  transactionType: 'income' | 'expense' | null;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
}

export interface SyncedCategoryVisibility {
  userId: string;
  categoryId: string;
  hidden: boolean;
}

export interface SyncedBudget {
  id: string;
  userId: string;
  categoryId: string;
  monthlyLimit: number;
  month: number;
  year: number;
}

export interface SyncedImportedFile {
  id: string;
  userId: string;
  fileName: string;
  fileType: string | null;
  bank: string | null;
  totalAmount: number;
  transactionsCount: number | null;
  referenceMonth: number | null;
  referenceYear: number | null;
  status: string;
  createdAt: Date;
}

export interface SyncedTransaction {
  id: string;
  userId: string;
  description: string;
  amount: number;
  type: string;
  categoryId: string | null;
  subCategoryId: string | null;
  transactionDate: Date;
  billingDate: Date;
  status: string;
  account: string | null;
  importedFileId: string | null;
}

class CoreFinanceServiceSyncClient {
  async syncCategory(payload: SyncedCategory): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/categories/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteCategory(id: string): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/categories/${id}`,
      method: 'DELETE',
    });
  }

  async syncCategoryVisibility(payload: SyncedCategoryVisibility): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/category-visibility/${payload.categoryId}`,
      method: 'PUT',
      body: payload,
    });
  }

  async syncBudget(payload: SyncedBudget): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/budgets/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteBudget(id: string): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/budgets/${id}`,
      method: 'DELETE',
    });
  }

  async syncImportedFile(payload: SyncedImportedFile): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/imported-files/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async deleteImportedFile(id: string): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/imported-files/${id}`,
      method: 'DELETE',
    });
  }

  async syncTransaction(payload: SyncedTransaction): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/transactions/${payload.id}`,
      method: 'PUT',
      body: payload,
    });
  }

  async bulkSyncTransactions(payload: { transactions: SyncedTransaction[] }): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: '/internal/sync/transactions/bulk',
      method: 'POST',
      body: payload,
    });
  }

  async deleteTransaction(id: string): Promise<void> {
    await performDualWrite({
      service: 'core-finance-service',
      baseUrl: env.CORE_FINANCE_SERVICE_URL,
      path: `/internal/sync/transactions/${id}`,
      method: 'DELETE',
    });
  }
}

export const coreFinanceServiceSyncClient = new CoreFinanceServiceSyncClient();
