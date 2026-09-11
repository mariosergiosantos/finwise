import { paymentFailedTemplate } from './payment-failed.template';

describe('paymentFailedTemplate', () => {
  it('renders a generic subject, html and text warning about the failed charge', () => {
    const result = paymentFailedTemplate({ eventId: 'evt_1' });

    expect(result.subject).toBe('Não conseguimos processar seu pagamento — FinWise');
    expect(result.html).toContain('falha ao cobrar');
    expect(result.text).toContain('falha ao cobrar');
  });
});
