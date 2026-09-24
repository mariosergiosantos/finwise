import { expect } from '@playwright/test';
import { config } from '../config';

export interface AssinaturaStripe {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  customer: string;
  items: { data: { price: { unit_amount: number } }[] };
}

async function stripe<T>(metodo: 'GET' | 'POST' | 'DELETE', caminho: string, form?: Record<string, string>): Promise<T> {
  const resposta = await fetch(`https://api.stripe.com/v1${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${config.stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const corpo = await resposta.json();
  if (!resposta.ok) throw new Error(`Stripe ${metodo} ${caminho} -> ${resposta.status}: ${JSON.stringify(corpo)}`);
  return corpo as T;
}

// Endpoints de listagem (consistentes), nao os de busca (com atraso de indexacao).
export async function assinaturaDoCliente(email: string): Promise<AssinaturaStripe> {
  const clientes = await stripe<{ data: { id: string }[] }>('GET', `/customers?email=${encodeURIComponent(email)}`);
  expect(clientes.data, `esperava 1 customer no Stripe com ${email}`).toHaveLength(1);
  const assinaturas = await stripe<{ data: AssinaturaStripe[] }>(
    'GET',
    `/subscriptions?customer=${clientes.data[0].id}&status=all`,
  );
  expect(assinaturas.data, `esperava 1 assinatura no Stripe para ${email}`).toHaveLength(1);
  return assinaturas.data[0];
}

export async function cancelarAgora(assinaturaId: string): Promise<void> {
  await stripe('DELETE', `/subscriptions/${assinaturaId}`);
}

// Troca o cartao por um que o Stripe aceita cadastrar mas recusa cobrar, e
// antecipa o ciclo para gerar uma cobranca agora.
export async function forcarCobrancaRecusada(assinatura: AssinaturaStripe): Promise<void> {
  const cartao = await stripe<{ id: string }>('POST', '/payment_methods/pm_card_chargeCustomerFail/attach', {
    customer: assinatura.customer,
  });
  await stripe('POST', `/subscriptions/${assinatura.id}`, {
    default_payment_method: cartao.id,
    billing_cycle_anchor: 'now',
    proration_behavior: 'none',
  });
}
