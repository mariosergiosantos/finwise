import crypto from 'crypto';
import { prisma } from './prisma';

export type CacheSource = 'exact_match' | 'similar_match' | 'ai_generated';

export class TransactionCacheService {
  generateHash(description: string): string {
    const normalized = description
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ');

    return crypto.createHash('sha256').update(normalized).digest('hex');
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

  /** Busca aproximada por primeira palavra, escopada por usuário (achado 8). */
  async getSimilar(description: string, userId: string) {
    const firstWord = description.toLowerCase().trim().split(/\s+/)[0];

    if (!firstWord || firstWord.length < 3) {
      return null;
    }

    return prisma.transactionCache.findFirst({
      where: { userId, description: { contains: firstWord, mode: 'insensitive' } },
      orderBy: { lastUsedAt: 'desc' },
    });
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
