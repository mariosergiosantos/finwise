import { openFinanceReconnectTemplate } from './open-finance-reconnect.template';
import { resolveEmailTemplate } from './registry';

describe('openFinanceReconnectTemplate', () => {
  const rendered = openFinanceReconnectTemplate({ institution: 'Nubank' });

  it('cita a instituicao no assunto e nos dois formatos', () => {
    expect(rendered.subject).toContain('Nubank');
    expect(rendered.html).toContain('Nubank');
    expect(rendered.text).toContain('Nubank');
  });

  it('explica o que a pessoa precisa fazer', () => {
    expect(rendered.text).toMatch(/reconecte/i);
    expect(rendered.text).toContain('transações');
  });

  it('escapa o nome no HTML', () => {
    expect(openFinanceReconnectTemplate({ institution: '<b>X</b>' }).html).not.toContain('<b>X</b>');
  });

  it('esta registrado com a chave usada pelo core-finance-service', () => {
    expect(resolveEmailTemplate('open-finance-reconnect')).toBe(openFinanceReconnectTemplate);
  });
});
