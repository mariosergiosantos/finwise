/** Violação de unique do Prisma (P2002): outra operação criou a mesma linha primeiro. */
export function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'P2002');
}
