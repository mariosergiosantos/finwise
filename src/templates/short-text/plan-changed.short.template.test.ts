import { planChangedShortTemplate } from './plan-changed.short.template';

describe('planChangedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = planChangedShortTemplate({
      previousPlanName: 'FREE',
      newPlanName: 'PRO',
      effectiveDate: '2026-09-11',
      direction: 'upgrade',
    });

    expect(result.body).toContain('FREE');
    expect(result.body).toContain('PRO');
    expect(result.body).toContain('2026-09-11');
    expect(result.body).not.toContain('<');
  });
});
