jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    institutionProduct: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

import { prisma } from '../../lib/prisma';
import { InstitutionService } from './institution.service';

const prismaMock = prisma as any;
const service = new InstitutionService();

describe('InstitutionService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should list institutions ordered by name', async () => {
    prismaMock.institution.findMany.mockResolvedValue([{ id: 'inst-1' }]);

    const result = await service.findAll('user-1');

    expect(prismaMock.institution.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1' },
        orderBy: { name: 'asc' },
      }),
    );
    expect(result).toEqual([{ id: 'inst-1' }]);
  });

  it('should create an institution', async () => {
    prismaMock.institution.create.mockResolvedValue({ id: 'inst-1' });

    const result = await service.create(
      { name: 'XP', sigla: 'XP', color: '#000000' },
      'user-1',
    );

    expect(prismaMock.institution.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { name: 'XP', sigla: 'XP', color: '#000000', userId: 'user-1' },
      }),
    );
    expect(result).toEqual({ id: 'inst-1' });
  });

  it('should return notFound when update affects no institutions', async () => {
    prismaMock.institution.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.update('inst-1', { name: 'Novo' }, 'user-1');

    expect(result).toEqual({ notFound: true });
  });

  it('should update and reload an institution', async () => {
    prismaMock.institution.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.institution.findFirst.mockResolvedValue({ id: 'inst-1', products: [] });

    const result = await service.update('inst-1', { color: '#111111' }, 'user-1');

    expect(result).toEqual({ id: 'inst-1', products: [] });
  });

  it('should return notFound when deleting a missing institution', async () => {
    prismaMock.institution.deleteMany.mockResolvedValue({ count: 0 });

    const result = await service.delete('inst-1', 'user-1');

    expect(result).toEqual({ notFound: true });
  });

  it('should return notFound when creating a product for a missing institution', async () => {
    prismaMock.institution.findFirst.mockResolvedValue(null);

    const result = await service.createProduct(
      'inst-1',
      { type: 'credit_card', nickname: 'Black' },
      'user-1',
    );

    expect(result).toEqual({ notFound: true });
  });

  it('should create a product when institution exists', async () => {
    prismaMock.institution.findFirst.mockResolvedValue({ id: 'inst-1', userId: 'user-1' });
    prismaMock.institutionProduct.create.mockResolvedValue({ id: 'prod-1' });

    const result = await service.createProduct(
      'inst-1',
      { type: 'credit_card', nickname: 'Black' },
      'user-1',
    );

    expect(result).toEqual({ ok: true, product: { id: 'prod-1' } });
  });

  it('should return notFound when product does not belong to institution', async () => {
    prismaMock.institution.findFirst.mockResolvedValue({ id: 'inst-1', userId: 'user-1' });
    prismaMock.institutionProduct.findFirst.mockResolvedValue(null);

    const result = await service.updateProduct(
      'inst-1',
      'prod-1',
      { nickname: 'Roxo' },
      'user-1',
    );

    expect(result).toEqual({ notFound: true });
  });

  it('should update a product when ownership is valid', async () => {
    prismaMock.institution.findFirst.mockResolvedValue({ id: 'inst-1', userId: 'user-1' });
    prismaMock.institutionProduct.findFirst.mockResolvedValue({ id: 'prod-1' });
    prismaMock.institutionProduct.update.mockResolvedValue({ id: 'prod-1', nickname: 'Roxo' });

    const result = await service.updateProduct(
      'inst-1',
      'prod-1',
      { nickname: 'Roxo' },
      'user-1',
    );

    expect(result).toEqual({ ok: true, product: { id: 'prod-1', nickname: 'Roxo' } });
  });

  it('should delete a product when ownership is valid', async () => {
    prismaMock.institution.findFirst.mockResolvedValue({ id: 'inst-1', userId: 'user-1' });
    prismaMock.institutionProduct.deleteMany.mockResolvedValue({ count: 1 });

    const result = await service.deleteProduct('inst-1', 'prod-1', 'user-1');

    expect(result).toEqual({ ok: true });
  });

  it('should return notFound when deleting a product from a missing institution', async () => {
    prismaMock.institution.findFirst.mockResolvedValue(null);

    const result = await service.deleteProduct('inst-1', 'prod-1', 'user-1');

    expect(result).toEqual({ notFound: true });
  });
});
