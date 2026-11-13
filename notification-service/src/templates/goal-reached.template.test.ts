import { goalReachedTemplate } from './goal-reached.template';

describe('goalReachedTemplate', () => {
  it('renders subject, html and text with formatted currency', () => {
    const result = goalReachedTemplate({ goalName: 'Reserva de emergência', targetAmount: 10000 });

    expect(result.subject).toBe('Meta "Reserva de emergência" atingida!');
    expect(result.html).toContain('Reserva de emergência');
    expect(result.html).toMatch(/R\$\s10\.000,00/);
    expect(result.text).toContain('Reserva de emergência');
    expect(result.text).toMatch(/Valor alvo: R\$\s10\.000,00/);
  });

  it('escapa o nome da meta, inclusive no título do e-mail', () => {
    const result = goalReachedTemplate({ goalName: '<img src=x onerror=1>', targetAmount: 10 });

    expect(result.html).not.toContain('<img src=x');
    expect(result.html).toContain('&lt;img src=x onerror=1&gt;');
  });
});
