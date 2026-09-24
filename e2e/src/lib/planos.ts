import { expect } from '@playwright/test';
import { lerJson } from './http';
import { api, Sessao } from './sessao';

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
