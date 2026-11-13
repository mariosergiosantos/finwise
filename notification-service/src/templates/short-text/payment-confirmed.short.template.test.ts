import { paymentConfirmedShortTemplate } from './payment-confirmed.short.template';

describe('paymentConfirmedShortTemplate', () => {
  it('renders a short body with interpolated data', () => {
    const result = paymentConfirmedShortTemplate({
      amount: 49.9,
      currency: 'BRL',
      periodEnd: '2026-10-11T15:00:00.000Z',
      hostedInvoiceUrl: 'https://example.com/invoice',
    });

    expect(result.body).toMatch(/R\$\s49,90/);
    expect(result.body).toContain('11/10/2026');
    expect(result.body).toContain('até');
    expect(result.body).not.toContain('<');
  });
});
