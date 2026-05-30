import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

const SERVICE_TOKEN = process.env.SERVICE_TOKEN ?? 'integration-service-token-0123456789';

export function serviceHeader(): { 'x-service-token': string } {
  return { 'x-service-token': SERVICE_TOKEN };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

export type FakeUser = {
  userId: string;
  token: string;
};

/**
 * core-finance-service nao tem cadastro proprio: a identidade vem do auth-service
 * via JWT. Aqui forjamos um JWT valido (assinado com o JWT_SECRET do app) cujo
 * claim `sub` e o que os controllers leem (request.user.sub).
 */
export function makeUser(
  app: FastifyInstance,
  overrides: Partial<{ userId: string }> = {},
): FakeUser {
  const userId = overrides.userId ?? randomUUID();
  const token = (app as any).jwt.sign({ sub: userId });
  return { userId, token };
}

export type SeededCategories = {
  /** Categoria-pai de sistema "Alimentacao". */
  parentId: string;
  /** Subcategoria de sistema "Restaurantes" (filha de Alimentacao). */
  subId: string;
  /** Categoria-pai de sistema "Outros" (fallback). */
  outrosId: string;
  /** Subcategoria de sistema "Outros/Nao Classificado". */
  outrosSubId: string;
};

/**
 * Semeia a arvore minima de categorias de SISTEMA usada pelos fluxos de
 * transacao/orcamento. Categorias de sistema sao visiveis a todos os usuarios.
 */
export async function seedSystemCategories(prisma: PrismaClient): Promise<SeededCategories> {
  const parent = await prisma.category.create({
    data: { name: 'Alimentacao', isSystem: true, transactionType: 'expense', ruleType: 'ESSENTIAL' },
  });
  const sub = await prisma.category.create({
    data: { name: 'Restaurantes', isSystem: true, parentId: parent.id, transactionType: 'expense' },
  });

  const outros = await prisma.category.create({
    data: { name: 'Outros', isSystem: true, transactionType: 'expense' },
  });
  const outrosSub = await prisma.category.create({
    data: { name: 'Outros/Nao Classificado', isSystem: true, parentId: outros.id, transactionType: 'expense' },
  });

  return { parentId: parent.id, subId: sub.id, outrosId: outros.id, outrosSubId: outrosSub.id };
}
