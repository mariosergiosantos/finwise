import { prisma } from '../../lib/prisma';
import { scopeUserIds, type DataScope } from '../../lib/data-scope';

/**
 * Orcamento como versao: cada linha de `budgets` vale do seu (mes, ano) em diante, ate existir
 * outra mais nova para a mesma categoria. Antes, cada mes era uma linha isolada e so a do mes
 * exato era lida: um orcamento criado em setembro sumia das analises em novembro, o alerta de
 * estouro so funcionava no mes de criacao e editar o limite num mes novo gerava um card duplicado.
 */
type VersionRow = {
  userId: string;
  categoryId: string;
  month: number;
  year: number;
  active: boolean;
  sharedWithFamily: boolean;
  category: { id: string; name: string } | null;
};

/** Filtro de "versoes que ja valem em (month, year)": do mesmo mes para tras. */
export function versionsUpTo(month: number, year: number) {
  return { OR: [{ year: { lt: year } }, { year, month: { lte: month } }] };
}

/**
 * Escolhe, entre todas as versoes, a vigente de cada (usuario, categoria) e so entao aplica a
 * visibilidade. A ordem importa: se o dono deixou de compartilhar na versao mais nova, uma
 * versao antiga ainda compartilhada nao pode reaparecer na visao da familia.
 */
export function pickEffectiveBudgets<T extends VersionRow>(rows: T[], scope: DataScope): T[] {
  const latest = new Map<string, T>();

  // `rows` chega da mais nova para a mais antiga: a primeira de cada chave e a vigente.
  for (const row of rows) {
    const key = `${row.userId}:${row.categoryId}`;
    if (!latest.has(key)) latest.set(key, row);
  }

  const visible = (row: T): boolean => {
    if (row.userId === scope.requesterId) return scope.includeOwn;
    return row.sharedWithFamily && scope.sharedOwnerIds.includes(row.userId);
  };

  return [...latest.values()]
    .filter((row) => row.active && visible(row))
    .sort((a, b) => (a.category?.name ?? '').localeCompare(b.category?.name ?? '', 'pt-BR'));
}

/** Orcamentos vigentes em (month, year) para o escopo, um por (usuario, categoria). */
export async function findEffectiveBudgets(scope: DataScope, month: number, year: number) {
  const rows = await prisma.budget.findMany({
    where: { userId: { in: scopeUserIds(scope) }, ...versionsUpTo(month, year) },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    include: { category: { select: { id: true, name: true } } },
  });

  return pickEffectiveBudgets(rows, scope);
}

/** A versao vigente de UMA categoria do usuario, ou `null` se nao ha (ou foi excluida). */
export async function findEffectiveBudget(userId: string, categoryId: string, month: number, year: number) {
  const version = await prisma.budget.findFirst({
    where: { userId, categoryId, ...versionsUpTo(month, year) },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    include: { category: { select: { id: true, name: true } } },
  });

  return version?.active ? version : null;
}
