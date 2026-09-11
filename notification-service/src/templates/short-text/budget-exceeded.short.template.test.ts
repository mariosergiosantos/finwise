import { budgetExceededShortTemplate } from './budget-exceeded.short.template';

describe('budgetExceededShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = budgetExceededShortTemplate({
      categoryName: 'Mercado',
      monthlyLimit: 500,
      actualSpent: 650.5,
      month: 9,
      year: 2026,
    });

    expect(result.body).toContain('Mercado');
    expect(result.body).toContain('09/2026');
    expect(result.body).toContain('500,00');
    expect(result.body).toContain('650,50');
    expect(result.body).not.toContain('<');
  });
});
