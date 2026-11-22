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

/** Resposta nao-2xx de um servico de dados; guarda o status para quem quiser tratar um caso. */
export class UserDataDomainError extends Error {
  constructor(public readonly domain: string, public readonly status: number) {
    super(`${domain} respondeu ${status}`);
    this.name = 'UserDataDomainError';
  }
}

export function defaultUserDataDomains(): UserDataDomain[] {
  return [
    { name: 'core-finance-service', baseUrl: env.CORE_FINANCE_SERVICE_URL, kind: 'by-user' },
    { name: 'billing-service', baseUrl: env.BILLING_SERVICE_URL, kind: 'by-user' },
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
    throw new UserDataDomainError(domain.name, response.status);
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
 * Tira a pessoa do grupo familiar (como membro, ou desfazendo o grupo de que e dona) na hora da
 * exclusao da conta. Sem isto, durante os 30 dias ate o purge o grupo continuaria vendo os dados
 * dela, herdando o plano Familia e ocupando vaga (AUTH-04). Idempotente no billing.
 */
export async function leaveBillingFamilyGroup(
  userId: string,
): Promise<{ leftGroup: boolean; dissolvedOwnGroup: boolean; endpointMissing?: true }> {
  const domain = defaultUserDataDomains().find((item) => item.name === 'billing-service') as UserDataDomain;
  try {
    return (await call(domain, 'POST', `/internal/users/${userId}/leave-family`, {})) as {
      leftGroup: boolean;
      dissolvedOwnGroup: boolean;
    };
  } catch (error) {
    // 404 = billing ainda na versao antiga, sem esta rota (ordem de subida do deploy). Nao ha o
    // que desfazer la; o purge definitivo tira a pessoa do grupo. Qualquer outro erro sobe.
    if (error instanceof UserDataDomainError && error.status === 404) {
      return { leftGroup: false, dissolvedOwnGroup: false, endpointMissing: true };
    }
    throw error;
  }
}

/**
 * Cancela a cobranca recorrente (no gateway) na hora. Sem isto, excluir a conta deixaria a
 * pessoa sendo cobrada ate o apagamento definitivo, 30 dias depois.
 */
export async function cancelBillingSubscription(userId: string): Promise<{ cancelled: boolean }> {
  const domain = defaultUserDataDomains().find((item) => item.name === 'billing-service') as UserDataDomain;
  return (await call(domain, 'POST', `/internal/users/${userId}/cancel-subscription`, {})) as { cancelled: boolean };
}
