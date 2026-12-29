/**
 * Aplica em memória o subconjunto de `where` do Prisma que as consultas de transação usam (AND, OR,
 * igualdade, `in`, faixa de datas, `null` e relação), para testar o que a consulta traz e não o seu formato.
 */
export function matchesWhere(row: unknown, where: unknown): boolean {
  return Object.entries(where as Record<string, unknown>).every(([key, condition]) => {
    if (key === 'AND') return (condition as unknown[]).every((item) => matchesWhere(row, item));
    if (key === 'OR') return (condition as unknown[]).some((item) => matchesWhere(row, item));

    const value = (row as Record<string, unknown>)[key];
    if (condition === null) return value === null;
    if (typeof condition !== 'object' || condition instanceof Date) return value === condition;

    const { in: list, gte, lte, lt, not, ...nested } = condition as { in?: unknown[]; gte?: Date; lte?: Date; lt?: Date; not?: null };
    if (not === null) return value !== null && value !== undefined;
    if (list) return list.includes(value);
    if (gte || lte || lt) {
      return value instanceof Date && (!gte || value >= gte) && (!lte || value <= lte) && (!lt || value < lt);
    }
    return Boolean(value) && matchesWhere(value, nested);
  });
}
