import { paymentConfirmedShortTemplate } from './payment-confirmed.short.template';

describe('paymentConfirmedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = paymentConfirmedShortTemplate({
      amount: 49.9,
      currency: 'BRL',
      periodEnd: '2026-10-11',
      hostedInvoiceUrl: 'https://example.com/invoice',
    });

    expect(result.body).toContain('BRL 49.90');
    expect(result.body).toContain('2026-10-11');
    expect(result.body).not.toContain('<');
  });
});
