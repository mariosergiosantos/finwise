import { budgetExceededTemplate } from './budget-exceeded.template';

describe('budgetExceededTemplate', () => {
  it('renders subject, html and text with formatted currency and period', () => {
    const result = budgetExceededTemplate({
      categoryName: 'Alimentacao',
      monthlyLimit: 500,
      actualSpent: 623.4,
      month: 9,
      year: 2026,
    });

    expect(result.subject).toBe('Orcamento de Alimentacao estourado');
    expect(result.html).toContain('Alimentacao');
    expect(result.html).toContain('R$ 500,00');
    expect(result.html).toContain('R$ 623,40');
    expect(result.html).toContain('09/2026');
    expect(result.text).toContain('R$ 623,40');
    expect(result.text).toContain('09/2026');
  });
});
