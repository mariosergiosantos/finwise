import { trialStartedShortTemplate } from './trial-started.short.template';

describe('trialStartedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = trialStartedShortTemplate({ trialEndsAt: '2026-09-18' });

    expect(result.body).toContain('2026-09-18');
    expect(result.body).not.toContain('<');
  });
});
