/**
 * Escapa os curingas do LIKE (`%`, `_`) e a barra de escape no texto recebido.
 * O `equals` com `mode: 'insensitive'` do Prisma vira `ILIKE $1` sem escapar nada: `_` e `%`
 * do e-mail funcionavam como curinga (`a_b@x.com` casava com `axb@x.com`).
 * O PostgreSQL usa a barra invertida como escape padrao do LIKE.
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
