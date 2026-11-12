import { passwordResetCodeTemplate } from './password-reset-code.template';

describe('passwordResetCodeTemplate', () => {
  it('renders the code and expiration in html and text', () => {
    const result = passwordResetCodeTemplate({ displayName: 'Maria', code: '012345', expiresInMinutes: 30 });

    expect(result.subject).toBe('Seu codigo de recuperacao de senha - FinWise');
    expect(result.html).toContain('012345');
    expect(result.html).toContain('30 minutos');
    expect(result.text).toContain('Seu codigo: 012345');
    expect(result.text).toContain('Maria');
  });

  it('uses the given product name and escapes html', () => {
    const result = passwordResetCodeTemplate({
      displayName: '<b>x</b>',
      code: '999999',
      expiresInMinutes: 30,
      product: 'FinWise Admin',
    });

    expect(result.subject).toContain('FinWise Admin');
    expect(result.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(result.html).not.toContain('<b>x</b>');
  });
});
