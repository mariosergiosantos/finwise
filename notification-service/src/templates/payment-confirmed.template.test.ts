import { paymentConfirmedTemplate } from './payment-confirmed.template';

describe('paymentConfirmedTemplate', () => {
  const base = { amount: 1229.9, currency: 'brl', periodEnd: '2026-02-01T00:00:00.000Z' };

  it('renders subject, html and text with the formatted amount and period', () => {
    const result = paymentConfirmedTemplate({ ...base, hostedInvoiceUrl: 'https://invoice.test/in_1' });

    expect(result.subject).toBe('Pagamento confirmado — FinWise');
    expect(result.html).toMatch(/R\$\s1\.229,90/);
    // 00:00 UTC de 01/02 ainda é 31/01 em Brasília.
    expect(result.html).toContain('31/01/2026');
    expect(result.html).not.toContain('2026-02-01T00:00');
    expect(result.html).toContain('href="https://invoice.test/in_1"');
    expect(result.text).toMatch(/Valor pago: R\$\s1\.229,90/);
    expect(result.text).toContain('Ver recibo completo: https://invoice.test/in_1');
  });

  it('omits the receipt link when there is no hosted invoice url', () => {
    const result = paymentConfirmedTemplate({ ...base, hostedInvoiceUrl: null });

    expect(result.html).not.toContain('Ver recibo completo');
    expect(result.text).not.toContain('Ver recibo completo');
  });

  it('descarta URL de recibo que não seja https (javascript:, http:)', () => {
    const js = paymentConfirmedTemplate({ ...base, hostedInvoiceUrl: 'javascript:alert(1)' });
    const http = paymentConfirmedTemplate({ ...base, hostedInvoiceUrl: 'http://invoice.test/in_1' });

    expect(js.html).not.toContain('javascript:');
    expect(http.html).not.toContain('http://invoice.test');
  });

  it('moeda inválida cai para BRL em vez de quebrar o envio', () => {
    const result = paymentConfirmedTemplate({ ...base, currency: 'xx', hostedInvoiceUrl: null });

    expect(result.html).toMatch(/R\$\s1\.229,90/);
  });
});
