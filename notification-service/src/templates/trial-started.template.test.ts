import { trialStartedTemplate } from './trial-started.template';

describe('trialStartedTemplate', () => {
  it('renders subject, html and text with trial end date and defaults the plan to Pro', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T00:00:00.000Z' });

    expect(result.subject).toBe('Seu trial Pro de 7 dias comecou');
    expect(result.html).toContain('2026-09-17T00:00:00.000Z');
    expect(result.text).toContain('2026-09-17T00:00:00.000Z');
    expect(result.text).toContain('plano Pro');
  });

  it('uses the plan name sent by the billing-service', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T00:00:00.000Z', planName: 'Família' });

    expect(result.subject).toBe('Seu trial Família de 7 dias comecou');
    expect(result.html).toContain('plano Família');
    expect(result.text).toContain('plano Família');
  });
});
