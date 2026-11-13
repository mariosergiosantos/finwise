import { trialStartedTemplate } from './trial-started.template';

describe('trialStartedTemplate', () => {
  it('renders subject, html and text with trial end date and defaults the plan to Pro', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T15:00:00.000Z' });

    expect(result.subject).toBe('Seu trial Pro de 7 dias começou');
    expect(result.html).toContain('17/09/2026');
    expect(result.html).not.toContain('2026-09-17T');
    expect(result.text).toContain('Termina em: 17/09/2026');
    expect(result.text).toContain('plano Pro');
  });

  it('uses the plan name sent by the billing-service', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T15:00:00.000Z', planName: 'Família' });

    expect(result.subject).toBe('Seu trial Família de 7 dias começou');
    expect(result.html).toContain('Família');
    expect(result.text).toContain('plano Família');
  });

  it('escapa o nome do plano', () => {
    const result = trialStartedTemplate({ trialEndsAt: '2026-09-17T15:00:00.000Z', planName: '<script>x</script>' });

    expect(result.html).not.toContain('<script>x</script>');
  });
});
