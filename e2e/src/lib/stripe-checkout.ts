import { Page } from '@playwright/test';
import { config } from '../config';

export const CARTOES = { aprovado: '4242424242424242', recusado: '4000000000000002' };

// Pagina de terceiros (checkout.stripe.com). Se a Stripe mudar o layout, os
// seletores abaixo quebram sem que isso seja bug do FinWise.
export async function preencherCheckout(page: Page, checkoutUrl: string, email: string, cartao: string): Promise<void> {
  await page.goto(checkoutUrl);
  const campoEmail = page.locator('#email');
  if (await campoEmail.isEditable({ timeout: 3_000 }).catch(() => false)) await campoEmail.fill(email);
  await page.locator('#cardNumber').fill(cartao);
  await page.locator('#cardExpiry').fill('12/34');
  await page.locator('#cardCvc').fill('123');
  const nome = page.locator('#billingName');
  if (await nome.isVisible().catch(() => false)) await nome.fill('Usuario E2E');
  await page.getByTestId('hosted-payment-submit-button').click();
}

// Espera a requisicao de navegacao para a URL de sucesso, e nao a carga da
// pagina: o finwise-hub (localhost:8080) nao precisa estar no ar.
export async function pagarCheckout(page: Page, checkoutUrl: string, email: string): Promise<void> {
  const destino = config.checkoutSuccessUrl.split('?')[0];
  const redirecionou = page.waitForRequest(
    (requisicao) => requisicao.isNavigationRequest() && requisicao.url().startsWith(destino),
    { timeout: 60_000 },
  );
  await preencherCheckout(page, checkoutUrl, email, CARTOES.aprovado);
  await redirecionou;
}
