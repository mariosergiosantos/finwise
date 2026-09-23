import { z } from 'zod';
import { billingServiceClient } from './billing-service.client';
import { createServiceLogger } from './logger-instance';

const logger = createServiceLogger('DataScope');

/**
 * Visao dos dados pedida pelo cliente (mesma semantica do core-finance-service):
 * - `self`: apenas os dados do proprio usuario (padrao);
 * - `family`: tudo do usuario + itens compartilhados dos demais membros ativos do grupo;
 * - `<userId>`: apenas os itens compartilhados daquele membro do grupo.
 */
export const scopeParamSchema = z
  .union([z.literal('self'), z.literal('family'), z.string().uuid()])
  .optional()
  .default('self')
  .describe('Visao dos dados: self (padrao), family ou o ID de um membro do grupo familiar');

export const scopeQuerySchema = z.object({ scope: scopeParamSchema });

export type ScopeParam = z.infer<typeof scopeParamSchema>;

export interface DataScope {
  requesterId: string;
  mode: 'self' | 'family' | 'member';
  /** Donos cujos itens COMPARTILHADOS entram na visao (nunca inclui o solicitante). */
  sharedOwnerIds: string[];
  /** Se os itens do proprio solicitante (inclusive privados) entram na visao. */
  includeOwn: boolean;
}

export function selfScope(userId: string): DataScope {
  return { requesterId: userId, mode: 'self', sharedOwnerIds: [], includeOwn: true };
}

/** Aceita o `userId` historico (visao individual) ou um escopo ja resolvido. */
export function asScope(userIdOrScope: string | DataScope): DataScope {
  return typeof userIdOrScope === 'string' ? selfScope(userIdOrScope) : userIdOrScope;
}

export async function resolveDataScope(requesterId: string, scope: ScopeParam = 'self'): Promise<DataScope> {
  if (scope === 'self' || scope === requesterId) {
    return selfScope(requesterId);
  }

  let memberIds: string[];

  try {
    ({ memberIds } = await billingServiceClient.getFamilyMembership(requesterId));
  } catch (err) {
    logger.warn({ err, requesterId }, 'Family membership lookup failed');

    if (scope === 'family') {
      // Degrada para a visao individual: nunca expoe dados de terceiros sem confirmacao do billing.
      return selfScope(requesterId);
    }

    throw Object.assign(new Error('Não foi possível validar o grupo familiar. Tente novamente.'), { statusCode: 503 });
  }

  const others = memberIds.filter((memberId) => memberId !== requesterId);

  if (scope === 'family') {
    return others.length === 0
      ? selfScope(requesterId)
      : { requesterId, mode: 'family', sharedOwnerIds: others, includeOwn: true };
  }

  if (!others.includes(scope)) {
    throw Object.assign(new Error('Este usuário não faz parte do seu grupo familiar.'), { statusCode: 403 });
  }

  return { requesterId, mode: 'member', sharedOwnerIds: [scope], includeOwn: false };
}

/**
 * Filtro para itens com flag propria de compartilhamento (investimentos, financiamentos):
 * itens do solicitante sempre entram; de outros membros, so os marcados `sharedWithFamily`.
 */
export function ownedScopeWhere(scope: DataScope): Record<string, unknown> {
  if (scope.mode === 'self') {
    return { userId: scope.requesterId };
  }

  const shared = { userId: { in: scope.sharedOwnerIds }, sharedWithFamily: true };

  return scope.includeOwn
    ? { OR: [{ userId: scope.requesterId }, shared] }
    : shared;
}
