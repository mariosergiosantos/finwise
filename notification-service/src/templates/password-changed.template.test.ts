import { passwordChangedTemplate } from './password-changed.template';

describe('passwordChangedTemplate', () => {
  it('renders the change notice with formatted date and guidance', () => {
    const result = passwordChangedTemplate({ displayName: 'Maria', changedAt: '2026-11-12T15:30:00.000Z' });

    expect(result.subject).toBe('Sua senha foi alterada - FinWise');
    expect(result.html).toContain('12/11/2026');
    expect(result.html).toContain('Se nao foi voce');
    expect(result.text).toContain('entre no sistema e altere sua senha');
    expect(result.text).toContain('Esqueci minha senha');
  });

  it('falls back to the raw value for an invalid date and escapes html', () => {
    const result = passwordChangedTemplate({
      displayName: '<i>y</i>',
      changedAt: 'agora',
      product: 'FinWise Admin',
    });

    expect(result.subject).toContain('FinWise Admin');
    expect(result.text).toContain('agora');
    expect(result.html).toContain('&lt;i&gt;y&lt;/i&gt;');
  });
});
