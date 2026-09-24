import { config } from '../config';

let tokenAdmin: string | undefined;

async function autenticar(): Promise<string> {
  // Um login por execucao: o admin-service limita 5 logins a cada 10 min e
  // nao tem modo integration-test.
  if (tokenAdmin) return tokenAdmin;
  const resposta = await fetch(`${config.adminApiUrl}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
  });
  if (!resposta.ok) throw new Error(`login do admin falhou: ${resposta.status} ${await resposta.text()}`);
  tokenAdmin = ((await resposta.json()) as { accessToken: string }).accessToken;
  return tokenAdmin;
}

async function admin<T>(metodo: 'POST' | 'PATCH', caminho: string, corpo: unknown): Promise<T> {
  const resposta = await fetch(`${config.adminApiUrl}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await autenticar()}` },
    body: JSON.stringify(corpo),
  });
  if (!resposta.ok) throw new Error(`admin ${metodo} ${caminho} -> ${resposta.status}: ${await resposta.text()}`);
  return (await resposta.json()) as T;
}

export async function criarCupom(codigo: string, percentual: number, planoId: string): Promise<void> {
  const promocao = await admin<{ id: string }>('POST', '/admin/promotions', {
    name: `Promo ${codigo}`,
    discountType: 'PERCENTAGE',
    discountValue: percentual,
    applicablePlanId: planoId,
    startsAt: new Date(Date.now() - 60_000).toISOString(),
  });
  await admin('PATCH', `/admin/promotions/${promocao.id}/status`, { status: 'ACTIVE' });
  await admin('POST', '/admin/coupons', { promotionId: promocao.id, code: codigo });
}
