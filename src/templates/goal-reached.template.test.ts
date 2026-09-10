import { goalReachedTemplate } from './goal-reached.template';

describe('goalReachedTemplate', () => {
  it('renders subject, html and text with formatted currency', () => {
    const result = goalReachedTemplate({
      goalName: 'Reserva de emergencia',
      targetAmount: 10000,
    });

    expect(result.subject).toBe('Meta "Reserva de emergencia" atingida!');
    expect(result.html).toContain('Reserva de emergencia');
    expect(result.html).toContain('R$ 10000,00');
    expect(result.text).toContain('Reserva de emergencia');
    expect(result.text).toContain('R$ 10000,00');
  });
});
