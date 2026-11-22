import { prisma } from './prisma';

/**
 * Garante que todas as contas referenciadas pertencem ao usuario. Necessario desde a
 * visao familiar: ids de contas compartilhadas por outros membros chegam ao cliente e
 * nao podem ser usados para lancar transacoes ou metas do usuario na conta de terceiros.
 */
export async function assertAccountsOwnedBy(
  userId: string,
  accountIds: Array<string | null | undefined>,
): Promise<void> {
  const ids = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];

  if (ids.length === 0) {
    return;
  }

  const owned = await prisma.account.count({ where: { userId, id: { in: ids } } });

  if (owned !== ids.length) {
    throw Object.assign(new Error('Conta informada não encontrada.'), { statusCode: 400 });
  }
}

export const CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE =
  'Esta conta é sincronizada com o banco: os lançamentos vêm do banco. Para lançar à mão, use uma conta manual.';

/** Codigo do corpo do 409: o hub distingue esta recusa dos outros 409 do PUT (transferencia, ajuste de saldo). */
export const CONNECTED_ACCOUNT_MANUAL_ENTRY_CODE = 'CONNECTED_ACCOUNT_MANUAL_ENTRY';

/**
 * Recusa (409) lancamento manual em conta conectada ao banco (`source: 'open_finance'`, o mesmo criterio
 * do ajuste de saldo, da transferencia e do aporte). O sync so pareia por `externalId`/`providerId`/
 * `fingerprint`, entao a linha digitada a mao seria duplicada na proxima sincronizacao (TX-06).
 *
 * Vale so para o que a PESSOA lanca: sync, conciliacao de fatura e geracao de recorrentes ja existentes
 * gravam pelo prisma e nao passam por aqui. Chame depois de `assertAccountsOwnedBy`.
 */
export async function assertAccountsAcceptManualEntries(
  userId: string,
  accountIds: Array<string | null | undefined>,
): Promise<void> {
  const ids = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];

  if (ids.length === 0) {
    return;
  }

  const connected = await prisma.account.findMany({
    where: { userId, id: { in: ids }, source: 'open_finance' },
    select: { id: true },
  });

  if (connected.length > 0) {
    throw Object.assign(new Error(CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE), {
      statusCode: 409,
      errorCode: CONNECTED_ACCOUNT_MANUAL_ENTRY_CODE,
    });
  }
}

/** Garante que a instituicao informada pertence ao usuario (ids de terceiros nunca sao aceitos). */
export async function assertInstitutionOwnedBy(
  userId: string,
  institutionId: string | null | undefined,
): Promise<void> {
  if (!institutionId) {
    return;
  }

  const owned = await prisma.institution.count({ where: { userId, id: institutionId } });

  if (owned !== 1) {
    throw Object.assign(new Error('Instituição informada não encontrada.'), { statusCode: 400 });
  }
}
