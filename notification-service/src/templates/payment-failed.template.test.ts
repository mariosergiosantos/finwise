import { env } from '../config/env';
import { paymentFailedTemplate } from './payment-failed.template';

describe('paymentFailedTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('renders a generic subject, html and text warning about the failed charge', () => {
    const result = paymentFailedTemplate({ eventId: 'evt_1' });

    expect(result.subject).toBe('Não conseguimos processar seu pagamento — FinWise');
    expect(result.html).toContain('falha ao cobrar');
    expect(result.text).toContain('falha ao cobrar');
  });

  it('indica o caminho no app quando não há link e traz o botão quando há', () => {
    const without = paymentFailedTemplate({ eventId: 'evt_1' });
    expect(without.html).not.toContain('Atualizar pagamento');
    expect(without.text).toContain('Configurações > Plano');

    env.APP_PUBLIC_URL = 'https://app.finwise.test';
    const withUrl = paymentFailedTemplate({ eventId: 'evt_1' });
    expect(withUrl.html).toContain('href="https://app.finwise.test/settings?tab=plan"');
  });
});
