describe('getPaymentProvider', () => {
  afterEach(() => {
    jest.resetModules();
  });

  it('resolves the Stripe provider by default', async () => {
    jest.doMock('../../config/env', () => ({ env: { PAYMENT_PROVIDER: 'stripe' } }));
    const { getPaymentProvider } = await import('./provider-factory');

    expect(getPaymentProvider().name).toBe('stripe');
  });

  it('resolves the Mercado Pago provider when configured', async () => {
    jest.doMock('../../config/env', () => ({ env: { PAYMENT_PROVIDER: 'mercadopago' } }));
    const { getPaymentProvider } = await import('./provider-factory');

    expect(getPaymentProvider().name).toBe('mercadopago');
  });

  it('caches the resolved provider across calls', async () => {
    jest.doMock('../../config/env', () => ({ env: { PAYMENT_PROVIDER: 'stripe' } }));
    const { getPaymentProvider } = await import('./provider-factory');

    expect(getPaymentProvider()).toBe(getPaymentProvider());
  });
});
