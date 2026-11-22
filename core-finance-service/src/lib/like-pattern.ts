/**
 * Escapa os curingas do LIKE (`%`, `_`) e a barra de escape no texto digitado pelo usuario.
 * O `contains` do Prisma vira `ILIKE '%texto%'` sem escapar nada: buscar `%` casava com tudo (TX-08).
 * O PostgreSQL usa a barra invertida como escape padrao do LIKE.
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
