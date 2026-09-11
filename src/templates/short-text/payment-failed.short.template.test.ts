import { paymentFailedShortTemplate } from './payment-failed.short.template';

describe('paymentFailedShortTemplate', () => {
  it('renders a fixed short body', () => {
    const result = paymentFailedShortTemplate({ eventId: 'evt_123' });

    expect(result.body).toContain('falha ao cobrar sua assinatura');
    expect(result.body).not.toContain('<');
  });
});
