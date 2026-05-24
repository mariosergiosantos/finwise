import { InstitutionService } from './institution.service';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    institutionProduct: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const mockInstitution = { id: 'i-1', name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: 'user-1', products: [] };

describe('InstitutionService', () => {
  const service = new InstitutionService();

  beforeEach(() => { jest.clearAllMocks(); });

  describe('findAll', () => {
    it('should call findMany with include products scoped to user', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([mockInstitution]);
      const result = await service.findAll('user-1');
      expect(prisma.institution.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { name: 'asc' },
        include: { products: { orderBy: { createdAt: 'asc' } } },
      });
      expect(result).toEqual([mockInstitution]);
    });

    it('should return empty array when user has no institutions', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([]);
      expect(await service.findAll('user-1')).toEqual([]);
    });
  });

  describe('create', () => {
    it('should create institution without type and return it with products', async () => {
      const created = { ...mockInstitution };
      (prisma.institution.create as jest.Mock).mockResolvedValue(created);
      await service.create({ name: 'Nubank', sigla: 'NU', color: '#6366f1' }, 'user-1');
      expect(prisma.institution.create).toHaveBeenCalledWith({
        data: { name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: 'user-1' },
        include: { products: true },
      });
    });
  });

  describe('update', () => {
    it('should update institution scoped to userId', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue(mockInstitution);
      await service.update('i-1', { name: 'Nubank Pro' }, 'user-1');
      expect(prisma.institution.update).toHaveBeenCalledWith({
        where: { id: 'i-1', userId: 'user-1' },
        data: { name: 'Nubank Pro' },
        include: { products: true },
      });
    });
  });

  describe('delete', () => {
    it('should return notFound when institution does not belong to user', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.delete('i-1', 'user-1')).toEqual({ notFound: true });
      expect(prisma.institution.delete).not.toHaveBeenCalled();
    });

    it('should delete and return ok when found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institution.delete as jest.Mock).mockResolvedValue({});
      expect(await service.delete('i-1', 'user-1')).toEqual({ ok: true });
      expect(prisma.institution.delete).toHaveBeenCalledWith({ where: { id: 'i-1' } });
    });
  });

  describe('createProduct', () => {
    it('should return notFound when institution does not belong to user', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      const result = await service.createProduct('i-1', { type: 'bank' }, 'user-1');
      expect(result).toEqual({ notFound: true });
      expect(prisma.institutionProduct.create).not.toHaveBeenCalled();
    });

    it('should create product and return ok with product', async () => {
      const product = { id: 'p-1', institutionId: 'i-1', type: 'bank', nickname: null };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue(product);
      const result = await service.createProduct('i-1', { type: 'bank' }, 'user-1');
      expect(prisma.institutionProduct.create).toHaveBeenCalledWith({
        data: { institutionId: 'i-1', type: 'bank', nickname: null },
      });
      expect(result).toEqual({ ok: true, product });
    });

    it('should pass nickname when provided', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue({});
      await service.createProduct('i-1', { type: 'credit_card', nickname: 'Roxo' }, 'user-1');
      expect(prisma.institutionProduct.create).toHaveBeenCalledWith({
        data: { institutionId: 'i-1', type: 'credit_card', nickname: 'Roxo' },
      });
    });
  });

  describe('updateProduct', () => {
    it('should return notFound when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1')).toEqual({ notFound: true });
    });

    it('should return notFound when product does not exist (P2025)', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockRejectedValue({ code: 'P2025' });
      expect(await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1')).toEqual({ notFound: true });
    });

    it('should update product and return ok with product', async () => {
      const product = { id: 'p-1', type: 'broker', nickname: null };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockResolvedValue(product);
      const result = await service.updateProduct('i-1', 'p-1', { type: 'broker' }, 'user-1');
      expect(prisma.institutionProduct.update).toHaveBeenCalledWith({
        where: { id: 'p-1', institutionId: 'i-1' },
        data: { type: 'broker' },
      });
      expect(result).toEqual({ ok: true, product });
    });
  });

  describe('deleteProduct', () => {
    it('should return notFound when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ notFound: true });
    });

    it('should return notFound when product does not exist (P2025)', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockRejectedValue({ code: 'P2025' });
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ notFound: true });
    });

    it('should delete product and return ok', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockResolvedValue({});
      expect(await service.deleteProduct('i-1', 'p-1', 'user-1')).toEqual({ ok: true });
      expect(prisma.institutionProduct.delete).toHaveBeenCalledWith({ where: { id: 'p-1', institutionId: 'i-1' } });
    });
  });
});
