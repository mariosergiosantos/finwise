import { env } from '../config/env';
import { signInternalToken } from './internal-jwt';

/**
 * Servicos que guardam dado pessoal do usuario, alem do proprio auth-service. A exportacao e a
 * eliminacao (LGPD, art. 18, V e VI) passam por todos eles: o auth-service e o unico que sabe
 * quem e a pessoa e, por isso, quem orquestra.
 */
export interface UserDataDomain {
  /** Nome do servico: e tambem a audiencia (`aud`) do token interno. */
  name: string;
  baseUrl: string;
  /** `by-user`: rota por id do usuario. `by-recipient`: so ha e-mail/telefone (notificacoes). */
  kind: 'by-user' | 'by-recipient';
}

const TIMEOUT_MS = 30_000;

export function defaultUserDataDomains(): UserDataDomain[] {
  return [
    { name: 'core-finance-service', baseUrl: env.CORE_FINANCE_SERVICE_URL, kind: 'by-user' },
    { name: 'billing-service', baseUrl: env.BILLING_SERVICE_URL, kind: 'by-user' },
    { name: 'wealth-service', baseUrl: env.WEALTH_SERVICE_URL, kind: 'by-user' },
    { name: 'ai-service', baseUrl: env.AI_SERVICE_URL, kind: 'by-user' },
    { name: 'notification-service', baseUrl: env.NOTIFICATION_SERVICE_URL, kind: 'by-recipient' },
  ];
}

async function call(domain: UserDataDomain, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(new URL(path, domain.baseUrl), {
    method,
    headers: {
      'x-service-token': signInternalToken(domain.name),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`${domain.name} respondeu ${response.status}`);
  }

  return response.json();
}

/** Tudo o que o servico guarda da pessoa. Falha (lanca) se o servico nao responder 2xx. */
export async function exportDomain(domain: UserDataDomain, userId: string, recipients: string[]): Promise<unknown> {
  const result = (domain.kind === 'by-user'
    ? await call(domain, 'GET', `/internal/users/${userId}/export`)
    : await call(domain, 'POST', '/internal/subject-data/export', { recipients })) as { data: unknown };

  return result.data;
}

/** Elimina tudo da pessoa no servico. Idempotente: repetir devolve contagens zeradas. */
export async function purgeDomain(domain: UserDataDomain, userId: string, recipients: string[]): Promise<unknown> {
  const result = (domain.kind === 'by-user'
    ? await call(domain, 'DELETE', `/internal/users/${userId}`)
    : await call(domain, 'POST', '/internal/subject-data/purge', { recipients })) as { deleted: unknown };

  return result.deleted;
}

/**
 * Cancela a cobranca recorrente (no gateway) na hora. Sem isto, excluir a conta deixaria a
 * pessoa sendo cobrada ate o apagamento definitivo, 30 dias depois.
 */
export async function cancelBillingSubscription(userId: string): Promise<{ cancelled: boolean }> {
  const domain = defaultUserDataDomains().find((item) => item.name === 'billing-service') as UserDataDomain;
  return (await call(domain, 'POST', `/internal/users/${userId}/cancel-subscription`, {})) as { cancelled: boolean };
}
