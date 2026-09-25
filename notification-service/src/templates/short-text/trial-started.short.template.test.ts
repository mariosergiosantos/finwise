import { trialStartedShortTemplate } from './trial-started.short.template';

describe('trialStartedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = trialStartedShortTemplate({ trialEndsAt: '2026-09-18' });

    expect(result.body).toContain('2026-09-18');
    expect(result.body).not.toContain('<');
  });

  it('uses the plan name sent by the billing-service and defaults to Pro', () => {
    expect(trialStartedShortTemplate({ trialEndsAt: '2026-09-18', planName: 'Família' }).body)
      .toContain('seu trial Família comecou');
    expect(trialStartedShortTemplate({ trialEndsAt: '2026-09-18' }).body)
      .toContain('seu trial Pro comecou');
  });
});
