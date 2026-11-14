import crypto from 'crypto';
import { prisma } from './prisma';

export type CacheSource = 'exact_match' | 'similar_match' | 'ai_generated' | 'fallback';

/** Abaixo disso a resposta da IA nao e memorizada: o usuario ainda precisa revisar. */
export const MIN_CACHEABLE_CONFIDENCE = 0.7;

export type CacheRow = Awaited<ReturnType<typeof prisma.transactionCache.findMany>>[number];

export interface CacheEntryInput {
  hash: string;
  description: string;
  category: string;
  subCategory: string | undefined;
  confidence: number;
}

export class TransactionCacheService {
  /**
   * Hash da chave do estabelecimento (ver `merchantKey`) mais o tipo da transacao:
   * o mesmo nome pode ser receita (estorno) ou despesa e nao compartilha categoria.
   */
  generateHash(key: string, type = ''): string {
    return crypto.createHash('sha256').update(`${key}|${type}`).digest('hex');
  }

  /**
   * Busca exata por hash, escopada por usuário (achado 8 do pentest 2026-09-26:
   * antes desta correção, a busca era global e vazava categorização entre tenants).
   */
  async getExact(hash: string, userId: string) {
    const cached = await prisma.transactionCache.findUnique({
      where: { userId_transactionHash: { userId, transactionHash: hash } },
    });

    if (cached) {
      prisma.transactionCache
        .update({ where: { id: cached.id }, data: { lastUsedAt: new Date() } })
        .catch(() => {});
    }

    return cached;
  }

  /** Uma consulta para o lote inteiro, escopada por usuário. */
  async getMany(userId: string, hashes: string[]): Promise<Map<string, CacheRow>> {
    if (hashes.length === 0) return new Map();

    const rows = await prisma.transactionCache.findMany({
      where: { userId, transactionHash: { in: hashes } },
    });

    if (rows.length > 0) {
      prisma.transactionCache
        .updateMany({ where: { id: { in: rows.map((row) => row.id) } }, data: { lastUsedAt: new Date() } })
        .catch(() => {});
    }

    return new Map(rows.map((row) => [row.transactionHash, row]));
  }

  /** Grava o cache escopado por usuário (achado 8). */
  async save(
    hash: string,
    description: string,
    category: string,
    subCategory: string | undefined,
    confidence: number,
    userId: string,
  ) {
    return prisma.transactionCache.upsert({
      where: { userId_transactionHash: { userId, transactionHash: hash } },
      create: {
        userId,
        transactionHash: hash,
        description: description.slice(0, 255),
        category: category.slice(0, 100),
        subCategory: subCategory?.slice(0, 100),
        confidence,
      },
      update: {
        category: category.slice(0, 100),
        subCategory: subCategory?.slice(0, 100),
        confidence,
        lastUsedAt: new Date(),
      },
    });
  }

  /** Grava so o que tem confianca para ser reaproveitado; devolve quantas linhas gravou. */
  async saveMany(userId: string, entries: CacheEntryInput[]): Promise<number> {
    const cacheable = entries.filter((entry) => entry.confidence >= MIN_CACHEABLE_CONFIDENCE);

    await Promise.all(
      cacheable.map((entry) =>
        this.save(entry.hash, entry.description, entry.category, entry.subCategory, entry.confidence, userId),
      ),
    );

    return cacheable.length;
  }

  async getStats() {
    const [totalCached, topCategories] = await Promise.all([
      prisma.transactionCache.count(),
      prisma.transactionCache.groupBy({
        by: ['category'],
        _count: { category: true },
        orderBy: { _count: { category: 'desc' } },
        take: 10,
      }),
    ]);

    return {
      totalCached,
      topCategories: topCategories.map((result) => ({
        category: result.category,
        count: result._count.category,
      })),
    };
  }

  async cleanup(daysOld = 180): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysOld);

    const result = await prisma.transactionCache.deleteMany({
      where: { lastUsedAt: { lt: cutoff } },
    });

    return result.count;
  }
}

export const transactionCacheService = new TransactionCacheService();
