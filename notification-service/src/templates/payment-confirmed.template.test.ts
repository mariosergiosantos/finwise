import { paymentConfirmedTemplate } from './payment-confirmed.template';

describe('paymentConfirmedTemplate', () => {
  it('renders subject, html and text with the formatted amount and period', () => {
    const result = paymentConfirmedTemplate({
      amount: 29.9,
      currency: 'BRL',
      periodEnd: '2026-02-01T00:00:00.000Z',
      hostedInvoiceUrl: 'https://invoice.test/in_1',
    });

    expect(result.subject).toBe('Pagamento confirmado — FinWise');
    expect(result.html).toContain('BRL 29.90');
    expect(result.html).toContain('2026-02-01T00:00:00.000Z');
    expect(result.html).toContain('https://invoice.test/in_1');
    expect(result.text).toContain('BRL 29.90');
    expect(result.text).toContain('https://invoice.test/in_1');
  });

  it('omits the receipt link when there is no hosted invoice url', () => {
    const result = paymentConfirmedTemplate({
      amount: 19.9,
      currency: 'BRL',
      periodEnd: '2026-03-01T00:00:00.000Z',
      hostedInvoiceUrl: null,
    });

    expect(result.html).not.toContain('Ver recibo completo');
    expect(result.text).not.toContain('Recibo:');
  });
});
