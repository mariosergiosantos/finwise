import { prisma } from './prisma';

/**
 * Garante que todas as categorias referenciadas sao do sistema ou pertencem ao usuario.
 * Necessario porque ids de categoria (em orcamentos, metas e como `parentId` de outra
 * categoria) chegam do cliente e nao podem apontar para uma categoria privada de outro
 * usuario (IDOR).
 */
export async function assertCategoryOwnedBy(
  userId: string,
  categoryIds: Array<string | null | undefined>,
): Promise<void> {
  const ids = [...new Set(categoryIds.filter((id): id is string => Boolean(id)))];

  if (ids.length === 0) {
    return;
  }

  const owned = await prisma.category.count({
    where: { id: { in: ids }, OR: [{ isSystem: true }, { userId }] },
  });

  if (owned !== ids.length) {
    throw Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 });
  }
}
