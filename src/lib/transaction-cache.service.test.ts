import { transactionCacheService } from './transaction-cache.service'
import { prisma } from './prisma'

jest.mock('./prisma', () => ({
  prisma: {
    transactionCache: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
  },
}))

const mockPrisma = prisma as jest.Mocked<typeof prisma>
const mockCache = mockPrisma.transactionCache as any

afterEach(() => jest.clearAllMocks())

describe('generateHash', () => {
  it('returns a 64-char hex string', () => {
    const hash = transactionCacheService.generateHash('UBER TRIP')
    expect(hash).toHaveLength(64)
    expect(hash).toMatch(/^[0-9a-f]+$/)
  })

  it('normalizes before hashing — same hash for equivalent descriptions', () => {
    const a = transactionCacheService.generateHash('UBER TRIP')
    const b = transactionCacheService.generateHash('  uber  trip  ')
    const c = transactionCacheService.generateHash('UBER   TRIP') // multiple spaces collapse
    expect(a).toBe(b)
    expect(a).toBe(c)
  })

  it('produces different hashes for different descriptions', () => {
    const a = transactionCacheService.generateHash('UBER')
    const b = transactionCacheService.generateHash('IFOOD')
    expect(a).not.toBe(b)
  })
})

describe('getExact', () => {
  it('returns null when no cache entry exists', async () => {
    mockCache.findUnique.mockResolvedValue(null)
    const result = await transactionCacheService.getExact('abc123')
    expect(result).toBeNull()
    expect(mockCache.update).not.toHaveBeenCalled()
  })

  it('returns cached entry and fires lastUsedAt update', async () => {
    const entry = { id: 1, transactionHash: 'abc123', category: 'Transporte', confidence: 0.95 }
    mockCache.findUnique.mockResolvedValue(entry)
    mockCache.update.mockResolvedValue(entry)

    const result = await transactionCacheService.getExact('abc123')
    expect(result).toEqual(entry)

    // update fires asynchronously — wait for microtasks
    await new Promise(r => setImmediate(r))
    expect(mockCache.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: expect.objectContaining({ lastUsedAt: expect.any(Date) }),
    })
  })
})

describe('getSimilar', () => {
  it('returns null when first word is too short (< 3 chars)', async () => {
    const result = await transactionCacheService.getSimilar('Mb 12345')
    expect(result).toBeNull()
    expect(mockCache.findFirst).not.toHaveBeenCalled()
  })

  it('queries by first word and returns most-recently-used match', async () => {
    const entry = { id: 2, category: 'Transporte', confidence: 0.9 }
    mockCache.findFirst.mockResolvedValue(entry)

    const result = await transactionCacheService.getSimilar('UBER TRIP 123')
    expect(result).toEqual(entry)
    expect(mockCache.findFirst).toHaveBeenCalledWith({
      where: { description: { contains: 'uber', mode: 'insensitive' } },
      orderBy: { lastUsedAt: 'desc' },
    })
  })

  it('returns null when no similar entry found', async () => {
    mockCache.findFirst.mockResolvedValue(null)
    const result = await transactionCacheService.getSimilar('MERCADO livre')
    expect(result).toBeNull()
  })
})

describe('save', () => {
  it('upserts the entry with truncated fields', async () => {
    mockCache.upsert.mockResolvedValue({})
    await transactionCacheService.save('hash64', 'UBER TRIP', 'Transporte', 'Uber/99', 0.95)

    expect(mockCache.upsert).toHaveBeenCalledWith({
      where: { transactionHash: 'hash64' },
      create: expect.objectContaining({
        transactionHash: 'hash64',
        description: 'UBER TRIP',
        category: 'Transporte',
        subCategory: 'Uber/99',
        confidence: 0.95,
      }),
      update: expect.objectContaining({
        category: 'Transporte',
        subCategory: 'Uber/99',
        confidence: 0.95,
      }),
    })
  })

  it('truncates description and category to their column limits', async () => {
    mockCache.upsert.mockResolvedValue({})
    const longDesc = 'a'.repeat(300)
    const longCat = 'b'.repeat(150)
    await transactionCacheService.save('h', longDesc, longCat, undefined, 0.5)

    const call = mockCache.upsert.mock.calls[0][0]
    expect(call.create.description).toHaveLength(255)
    expect(call.create.category).toHaveLength(100)
    expect(call.create.subCategory).toBeUndefined()
  })
})

describe('getStats', () => {
  it('returns totalCached and mapped topCategories', async () => {
    mockCache.count.mockResolvedValue(42)
    mockCache.groupBy.mockResolvedValue([
      { category: 'Alimentação', _count: { category: 20 } },
      { category: 'Transporte', _count: { category: 15 } },
    ])

    const stats = await transactionCacheService.getStats()
    expect(stats.totalCached).toBe(42)
    expect(stats.topCategories).toEqual([
      { category: 'Alimentação', count: 20 },
      { category: 'Transporte', count: 15 },
    ])
  })
})

describe('cleanup', () => {
  it('deletes entries older than daysOld and returns count', async () => {
    mockCache.deleteMany.mockResolvedValue({ count: 7 })

    const deleted = await transactionCacheService.cleanup(180)
    expect(deleted).toBe(7)

    const call = mockCache.deleteMany.mock.calls[0][0]
    expect(call.where.lastUsedAt.lt).toBeInstanceOf(Date)

    const cutoff = call.where.lastUsedAt.lt as Date
    const expectedCutoff = new Date()
    expectedCutoff.setDate(expectedCutoff.getDate() - 180)
    expect(Math.abs(cutoff.getTime() - expectedCutoff.getTime())).toBeLessThan(1000)
  })

  it('defaults to 180 days when called without argument', async () => {
    mockCache.deleteMany.mockResolvedValue({ count: 0 })
    await transactionCacheService.cleanup()
    expect(mockCache.deleteMany).toHaveBeenCalled()
  })
})
