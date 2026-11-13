import { passwordResetCodeTemplate } from './password-reset-code.template';

describe('passwordResetCodeTemplate', () => {
  it('renders the code and expiration in html and text', () => {
    const result = passwordResetCodeTemplate({ displayName: 'Maria', code: '012345', expiresInMinutes: 30 });

    expect(result.subject).toBe('Seu código de recuperação de senha - FinWise');
    expect(result.html).toContain('012345');
    expect(result.html).toContain('30 minutos');
    expect(result.html).toContain('ignore este e-mail');
    expect(result.text).toContain('Seu código: 012345');
    expect(result.text).toContain('Maria');
    expect(result.text).toContain('ignore este e-mail');
  });

  it('não expõe o código no preheader (pré-visualização da caixa de entrada)', () => {
    const result = passwordResetCodeTemplate({ displayName: 'Maria', code: '012345', expiresInMinutes: 30 });
    const preheader = result.html.match(/display:none[^>]*>([^<]*)</)?.[1] ?? '';

    expect(preheader).not.toContain('012345');
  });

  it('é um e-mail de segurança: sem link de preferências de notificação', () => {
    const result = passwordResetCodeTemplate({ displayName: 'Maria', code: '012345', expiresInMinutes: 30 });

    expect(result.html).not.toContain('Preferências de notificação');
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
