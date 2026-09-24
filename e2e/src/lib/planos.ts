import { expect } from '@playwright/test';
import { esperarStatus, lerJson } from './http';
import { api, renovarToken, Sessao } from './sessao';

export type Plano = 'FREE' | 'PRO' | 'FAMILY';

export interface Assinatura {
  planType: Plano;
  effectivePlanType: Plano;
  status: string;
  hadTrial: boolean;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
}

export async function lerAssinatura(s: Sessao): Promise<Assinatura> {
  return lerJson<Assinatura>(await api.get(s, '/subscriptions/me'), 200);
}

// Polling: o plano muda por webhook do Stripe ou por evento Redis, nunca na hora.
export async function esperarPlano(s: Sessao, plano: Plano): Promise<void> {
  await expect
    .poll(async () => (await lerAssinatura(s)).effectivePlanType, {
      timeout: 30_000,
      message: `plano de ${s.email} nao virou ${plano}. O 'stripe listen' esta rodando?`,
    })
    .toBe(plano);
}

export async function ativarTrialPro(s: Sessao, opcoes: { renovarToken?: boolean } = {}): Promise<void> {
  // CONTORNO DO BUG 2: o cadastro nao cria a assinatura no billing e o trial
  // responde 409 sem ela. Remover o PUT quando o bug for corrigido.
  // TODO: ao remover o PUT, o refresh do token abaixo passa a disputar com a
  // invalidacao do cache de plano do auth-service (120s de TTL). Conferir no
  // JWT renovado que planType != FREE antes de seguir; senao "insights de IA"
  // falha com 402 igual ao bug 7.
  await esperarStatus(await api.put(s, '/subscriptions/me/plan', { planType: 'FREE' }), 200);
  await esperarStatus(await api.post(s, '/subscriptions/trial'), 201);
  // O ai-service le o plano do JWT (bug 7); sem renovar, o token ainda diz FREE.
  if (opcoes.renovarToken ?? true) await renovarToken(s);
}
