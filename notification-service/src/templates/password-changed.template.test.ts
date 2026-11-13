import { env } from '../config/env';
import { passwordChangedTemplate } from './password-changed.template';

describe('passwordChangedTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('renders the change notice with formatted date and guidance', () => {
    const result = passwordChangedTemplate({ displayName: 'Maria', changedAt: '2026-11-12T15:30:00.000Z' });

    expect(result.subject).toBe('Sua senha foi alterada - FinWise');
    // 15:30 UTC = 12:30 em Brasília.
    expect(result.html).toContain('12/11/2026, 12:30');
    expect(result.html).toContain('Se não foi você');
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

  it('o botão de redefinição só existe no portal, não no admin', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test';

    const portal = passwordChangedTemplate({ displayName: 'Maria', changedAt: '2026-11-12T15:30:00.000Z' });
    const admin = passwordChangedTemplate({ displayName: 'Ops', changedAt: '2026-11-12T15:30:00.000Z', product: 'FinWise Admin' });

    expect(portal.html).toContain('href="https://app.finwise.test/esqueci-senha"');
    expect(admin.html).not.toContain('esqueci-senha');
  });
});
