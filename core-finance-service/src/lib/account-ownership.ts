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
