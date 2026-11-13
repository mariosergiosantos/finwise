import { goalReachedShortTemplate } from './goal-reached.short.template';

describe('goalReachedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = goalReachedShortTemplate({ goalName: 'Viagem', targetAmount: 3000 });

    expect(result.body).toContain('Viagem');
    expect(result.body).toContain('Você atingiu');
    expect(result.body).toMatch(/R\$\s3\.000,00/);
    expect(result.body).not.toContain('<');
  });
});
