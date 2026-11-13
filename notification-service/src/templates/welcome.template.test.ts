import { env } from '../config/env';
import { welcomeTemplate } from './welcome.template';

describe('welcomeTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('renders subject, html and text with interpolated data', () => {
    const result = welcomeTemplate({ displayName: 'Maria', email: 'maria@test.com' });

    expect(result.subject).toBe('Bem-vindo(a) ao FinWise!');
    expect(result.html).toContain('Olá, Maria!');
    expect(result.html).toContain('<strong>maria@test.com</strong>');
    expect(result.text).toContain('Olá, Maria!');
    expect(result.text).toContain('maria@test.com');
  });

  it('escapa nome e e-mail no HTML', () => {
    const result = welcomeTemplate({ displayName: '<img src=x onerror=1>', email: 'a"<b>@test.com' });

    expect(result.html).not.toContain('<img src=x');
    expect(result.html).toContain('&lt;img src=x onerror=1&gt;');
    expect(result.html).not.toContain('<b>@test.com');
  });

  it('sem APP_PUBLIC_URL mantém a instrução em texto, sem botão', () => {
    const result = welcomeTemplate({ displayName: 'Maria', email: 'maria@test.com' });

    expect(result.html).not.toContain('Abrir o FinWise');
    expect(result.html).toContain('Acesse o FinWise com esse e-mail');
  });

  it('com APP_PUBLIC_URL traz o botão e os links do rodapé', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test/';
    const result = welcomeTemplate({ displayName: 'Maria', email: 'maria@test.com' });

    expect(result.html).toContain('href="https://app.finwise.test/dashboard"');
    expect(result.html).toContain('href="https://app.finwise.test/privacidade"');
    expect(result.html).toContain('href="https://app.finwise.test/settings?tab=notifications"');
    expect(result.text).toContain('Abrir o FinWise: https://app.finwise.test/dashboard');
  });
});
