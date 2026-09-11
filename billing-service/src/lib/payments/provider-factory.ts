import { env } from '../../config/env';
import { MercadoPagoProvider } from './mercadopago.provider';
import { StripeProvider } from './stripe.provider';
import type { PaymentProvider } from './payment-provider.interface';

let cachedProvider: PaymentProvider | null = null;

/**
 * Resolve a implementação de `PaymentProvider` a partir de `PAYMENT_PROVIDER`. Cacheada
 * (env não muda em runtime); os testes que precisam trocar o provider devem mockar
 * `../../config/env` antes de importar este módulo.
 */
export function getPaymentProvider(): PaymentProvider {
  if (cachedProvider) return cachedProvider;

  cachedProvider = env.PAYMENT_PROVIDER === 'mercadopago' ? new MercadoPagoProvider() : new StripeProvider();
  return cachedProvider;
}
