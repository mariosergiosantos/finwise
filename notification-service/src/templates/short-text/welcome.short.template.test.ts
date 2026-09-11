import { welcomeShortTemplate } from './welcome.short.template';

describe('welcomeShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = welcomeShortTemplate({ displayName: 'Maria', email: 'maria@test.com' });

    expect(result.body).toContain('Maria');
    expect(result.body).toContain('maria@test.com');
    expect(result.body).not.toContain('<');
  });
});
