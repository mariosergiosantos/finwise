import { FEATURE_KEYS } from './feature-keys';

describe('FEATURE_KEYS', () => {
  it('exports the canonical billing feature keys', () => {
    expect(FEATURE_KEYS).toEqual({
      TRANSACTIONS_PER_MONTH: 'transactions_per_month',
      BUDGETS_ACTIVE: 'budgets_active',
      ACCOUNTS_ACTIVE: 'accounts_active',
      GOALS_ACTIVE: 'goals_active',
      FAMILY_MEMBERS: 'family_members',
      AI_CATEGORIZATION: 'ai_categorization',
      AI_CHAT: 'ai_chat',
      INVOICE_PARSING: 'invoice_parsing',
      ADVANCED_ANALYTICS: 'advanced_analytics',
      WEALTH_MANAGEMENT: 'wealth_management',
      OPEN_FINANCE_CONNECTIONS: 'open_finance_connections',
    });
  });
});
