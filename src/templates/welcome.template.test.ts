import { welcomeTemplate } from './welcome.template';

describe('welcomeTemplate', () => {
  it('renders subject, html and text with interpolated data', () => {
    const result = welcomeTemplate({ displayName: 'Maria', email: 'maria@test.com' });

    expect(result.subject).toBe('Bem-vindo(a) ao FinWise!');
    expect(result.html).toContain('Maria');
    expect(result.html).toContain('maria@test.com');
    expect(result.text).toContain('Maria');
    expect(result.text).toContain('maria@test.com');
  });
});
