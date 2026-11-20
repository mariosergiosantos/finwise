import { resolveShortTextTemplate } from './registry';

describe('resolveShortTextTemplate', () => {
  it.each(['welcome', 'plan-changed', 'trial-started', 'trial-ending', 'trial-ended', 'budget-exceeded', 'goal-reached', 'payment-confirmed', 'payment-failed', 'family-invite'])(
    'resolves a body for known key %s',
    (key) => {
      const result = resolveShortTextTemplate(key, {
        displayName: 'Maria',
        email: 'maria@test.com',
        previousPlanName: 'FREE',
        newPlanName: 'PRO',
        effectiveDate: '2026-09-11',
        direction: 'upgrade',
        trialEndsAt: '2026-09-18',
        categoryName: 'Mercado',
        monthlyLimit: 500,
        actualSpent: 650,
        month: 9,
        year: 2026,
        goalName: 'Viagem',
        targetAmount: 3000,
        amount: 49.9,
        currency: 'BRL',
        periodEnd: '2026-10-11',
        hostedInvoiceUrl: null,
        eventId: 'evt_123',
        ownerName: 'Ana',
      });

      expect(result).not.toBeNull();
      expect(typeof result?.body).toBe('string');
      expect(result?.body.length).toBeGreaterThan(0);
    },
  );

  it('returns null for an unknown key', () => {
    expect(resolveShortTextTemplate('unknown-key', {})).toBeNull();
  });
});
