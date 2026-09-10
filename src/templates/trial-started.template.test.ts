import { trialStartedTemplate } from './trial-started.template';

describe('trialStartedTemplate', () => {
  it('renders subject, html and text with trial end date', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T00:00:00.000Z' });

    expect(result.subject).toBe('Seu trial Pro de 7 dias comecou');
    expect(result.html).toContain('2026-09-17T00:00:00.000Z');
    expect(result.text).toContain('2026-09-17T00:00:00.000Z');
  });
});
