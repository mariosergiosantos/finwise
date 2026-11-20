import { resolveEmailTemplate } from './registry';

describe('resolveEmailTemplate', () => {
  it.each(['welcome', 'plan-changed', 'trial-started', 'trial-ending', 'trial-ended', 'budget-exceeded', 'goal-reached', 'payment-confirmed', 'payment-failed', 'family-invite', 'password-reset-code', 'password-changed', 'email-verification-code'])(
    'resolves a function for known key %s',
    (key) => {
      expect(typeof resolveEmailTemplate(key)).toBe('function');
    },
  );

  it('returns undefined for an unknown key', () => {
    expect(resolveEmailTemplate('unknown-key')).toBeUndefined();
  });
});
