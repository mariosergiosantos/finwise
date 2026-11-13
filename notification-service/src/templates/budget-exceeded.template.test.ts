import { budgetExceededTemplate } from './budget-exceeded.template';

describe('budgetExceededTemplate', () => {
  const data = { categoryName: 'Alimentação', monthlyLimit: 500, actualSpent: 1623.4, month: 9, year: 2026 };

  it('renders subject, html and text with formatted currency and period', () => {
    const result = budgetExceededTemplate(data);

    expect(result.subject).toBe('Orçamento de Alimentação estourado');
    expect(result.html).toContain('Alimentação');
    expect(result.html).toMatch(/R\$\s500,00/);
    expect(result.html).toMatch(/R\$\s1\.623,40/);
    expect(result.html).toContain('setembro de 2026');
    expect(result.text).toMatch(/Gasto atual: R\$\s1\.623,40/);
    expect(result.text).toContain('setembro de 2026');
  });

  it('destaca o gasto atual como valor negativo', () => {
    const result = budgetExceededTemplate(data);

    expect(result.html).toMatch(/color:#bc2e24[^>]*>R\$\s1\.623,40/);
  });

  it('escapa o nome da categoria no corpo e no título', () => {
    const result = budgetExceededTemplate({ ...data, categoryName: '<script>alert(1)</script>' });

    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
