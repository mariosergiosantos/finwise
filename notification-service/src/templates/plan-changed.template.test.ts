import { planChangedTemplate } from './plan-changed.template';

describe('planChangedTemplate', () => {
  it('renders upgrade message', () => {
    const result = planChangedTemplate({
      previousPlanName: 'Free',
      newPlanName: 'Pro',
      effectiveDate: '2026-09-10T15:00:00.000Z',
      direction: 'upgrade',
    });

    expect(result.subject).toBe('Seu plano FinWise foi atualizado para Pro');
    expect(result.html).toContain('Free');
    expect(result.html).toContain('Pro');
    expect(result.html).toContain('10/09/2026');
    expect(result.html).not.toContain('2026-09-10T');
    expect(result.html).toContain('Aproveite os novos recursos');
    expect(result.text).toContain('Free');
    expect(result.text).toContain('Pro');
  });

  it('renders downgrade message', () => {
    const result = planChangedTemplate({
      previousPlanName: 'Pro',
      newPlanName: 'Free',
      effectiveDate: '2026-09-10',
      direction: 'downgrade',
    });

    expect(result.html).toContain('podem ter sido desabilitados');
    expect(result.text).toContain('podem ter sido desabilitados');
  });

  it('escapa os nomes dos planos', () => {
    const result = planChangedTemplate({
      previousPlanName: '<b>A</b>',
      newPlanName: '<i>B</i>',
      effectiveDate: '2026-09-10',
      direction: 'upgrade',
    });

    expect(result.html).not.toContain('<b>A</b>');
    expect(result.html).not.toContain('<i>B</i>');
  });
});
