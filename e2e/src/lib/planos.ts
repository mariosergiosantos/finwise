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

function planoDoToken(token: string): string | undefined {
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return payload.planType;
}

export async function ativarTrialPro(s: Sessao, opcoes: { renovarToken?: boolean } = {}): Promise<void> {
  await esperarStatus(await api.post(s, '/subscriptions/trial'), 201);
  // O front ainda le o plano do JWT. O auth guarda o plano em cache e so o
  // descarta ao consumir o evento billing.plan_updated, entao um refresh logo
  // apos o trial pode devolver FREE: renova ate o token refletir o trial.
  if (opcoes.renovarToken ?? true) {
    await expect
      .poll(
        async () => {
          await renovarToken(s);
          return planoDoToken(s.token);
        },
        { timeout: 30_000, message: `o token de ${s.email} nao refletiu o trial PRO` },
      )
      .not.toBe('FREE');
  }
}
