import { env } from '../../config/env';
import { appLink, safeHttpsUrl } from './links';

describe('appLink', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('sem APP_PUBLIC_URL não há link', () => {
    expect(appLink('/budgets')).toBeNull();
  });

  it('junta base e rota sem barras duplicadas', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test/';
    expect(appLink('/budgets')).toBe('https://app.finwise.test/budgets');
    expect(appLink('settings?tab=plan')).toBe('https://app.finwise.test/settings?tab=plan');
  });
});

describe('safeHttpsUrl', () => {
  it('só aceita https', () => {
    expect(safeHttpsUrl('https://invoice.test/in_1')).toBe('https://invoice.test/in_1');
    expect(safeHttpsUrl('http://invoice.test/in_1')).toBeNull();
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpsUrl('não é url')).toBeNull();
    expect(safeHttpsUrl(null)).toBeNull();
    expect(safeHttpsUrl(undefined)).toBeNull();
  });
});
