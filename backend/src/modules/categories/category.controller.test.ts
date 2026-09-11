import { CategoryController } from './category.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    category: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    transaction: {
      count: jest.fn(),
    },
    userCategoryVisibility: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

const SYSTEM_ID  = 'a1000000-0000-4000-8000-000000000001';
const CUSTOM_ID  = '550e8400-e29b-41d4-a716-446655440099';
const USER_ID    = 'user-1';

const mockSystemCategory = {
  id: SYSTEM_ID, name: 'Alimentação', parentId: null, userId: null,
  ruleType: null, transactionType: 'expense', isSystem: true, createdAt: new Date(), updatedAt: new Date(),
};

const mockCustomCategory = {
  id: CUSTOM_ID, name: 'Minha Cat', parentId: null, userId: USER_ID,
  ruleType: null, transactionType: 'expense', isSystem: false, createdAt: new Date(), updatedAt: new Date(),
};

describe('CategoryController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return category tree with children', async () => {
      const subcategory = { ...mockSystemCategory, id: 'b1000000-0000-4000-8000-000000000001', name: 'Restaurante', parentId: SYSTEM_ID };
      (prisma.category.findMany as jest.Mock).mockResolvedValue([mockSystemCategory, subcategory]);

      await CategoryController.list(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'Alimentação',
            children: expect.arrayContaining([
              expect.objectContaining({ name: 'Restaurante' }),
            ]),
          }),
        ])
      );
    });

    it('should return empty array when no categories exist', async () => {
      (prisma.category.findMany as jest.Mock).mockResolvedValue([]);

      await CategoryController.list(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  describe('getById', () => {
    it('should return category when found', async () => {
      const catWithChildren = { ...mockSystemCategory, children: [] };
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(catWithChildren);
      mockRequest.params = { id: SYSTEM_ID };

      await CategoryController.getById(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Alimentação' }));
    });

    it('should return 404 when category not found', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: CUSTOM_ID };

      await CategoryController.getById(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Categoria não encontrada' });
    });
  });

  describe('create', () => {
    it('should create a custom category and return 201', async () => {
      (prisma.category.create as jest.Mock).mockResolvedValue(mockCustomCategory);
      mockRequest.body = { name: 'Minha Cat' };

      await CategoryController.create(mockRequest, mockReply);

      expect(prisma.category.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'Minha Cat', isSystem: false, userId: USER_ID }),
        })
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Minha Cat', isSystem: false }));
    });

    it('should return 409 when category name already exists in same context', async () => {
      (prisma.category.create as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.body = { name: 'Minha Cat' };

      await CategoryController.create(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should rethrow unexpected create errors', async () => {
      const error = new Error('unexpected create failure');
      (prisma.category.create as jest.Mock).mockRejectedValue(error);
      mockRequest.body = { name: 'Minha Cat' };

      await expect(CategoryController.create(mockRequest, mockReply)).rejects.toThrow('unexpected create failure');
    });
  });

  describe('update', () => {
    it('should update a custom category', async () => {
      const updated = { ...mockCustomCategory, name: 'Novo Nome' };
      (prisma.category.update as jest.Mock).mockResolvedValue(updated);
      mockRequest.params = { id: CUSTOM_ID };
      mockRequest.body = { name: 'Novo Nome' };

      await CategoryController.update(mockRequest, mockReply);

      expect(prisma.category.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: CUSTOM_ID, userId: USER_ID, isSystem: false },
          data: expect.objectContaining({ name: 'Novo Nome' }),
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Novo Nome' }));
    });

    it('should return 404 when category not found or is system category', async () => {
      (prisma.category.update as jest.Mock).mockRejectedValue({ code: 'P2025' });
      mockRequest.params = { id: SYSTEM_ID };
      mockRequest.body = { name: 'Hack' };

      await CategoryController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should return 409 when update collides with an existing name', async () => {
      (prisma.category.update as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.params = { id: CUSTOM_ID };
      mockRequest.body = { name: 'Duplicada' };

      await CategoryController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('categoria') })
      );
    });

    it('should rethrow unexpected update errors', async () => {
      const error = new Error('unexpected update failure');
      (prisma.category.update as jest.Mock).mockRejectedValue(error);
      mockRequest.params = { id: CUSTOM_ID };
      mockRequest.body = { name: 'Nova' };

      await expect(CategoryController.update(mockRequest, mockReply)).rejects.toThrow('unexpected update failure');
    });
  });

  describe('delete', () => {
    it('should return 404 when category not found', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: CUSTOM_ID };

      await CategoryController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Categoria não encontrada' });
    });

    it('should return 403 when trying to delete a system category', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(mockSystemCategory);
      mockRequest.params = { id: SYSTEM_ID };

      await CategoryController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(403);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Categorias do sistema não podem ser removidas' });
    });

    it('should return 409 when category has associated transactions', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(mockCustomCategory);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(3);
      mockRequest.params = { id: CUSTOM_ID };

      await CategoryController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Categoria em uso por transações existentes' });
    });

    it('should delete a custom category with no transactions and return 204', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(mockCustomCategory);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.delete as jest.Mock).mockResolvedValue(mockCustomCategory);
      mockRequest.params = { id: CUSTOM_ID };

      await CategoryController.delete(mockRequest, mockReply);

      expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: CUSTOM_ID } });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });
  });

  describe('getVisibility', () => {
    it('should return the visibility list for the authenticated user', async () => {
      const mockVisibility = [{ categoryId: SYSTEM_ID, hidden: true }];
      (prisma.userCategoryVisibility.findMany as jest.Mock).mockResolvedValue(mockVisibility);

      await CategoryController.getVisibility(mockRequest, mockReply);

      expect(prisma.userCategoryVisibility.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER_ID } })
      );
      expect(mockReply.send).toHaveBeenCalledWith(mockVisibility);
    });

    it('should return empty array when no visibility prefs exist', async () => {
      (prisma.userCategoryVisibility.findMany as jest.Mock).mockResolvedValue([]);

      await CategoryController.getVisibility(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  describe('setVisibility', () => {
    it('should return 404 when the system category does not exist', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: SYSTEM_ID };
      mockRequest.body = { hidden: true };

      await CategoryController.setVisibility(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Categoria de sistema não encontrada' });
    });

    it('should upsert visibility and return 204 on success', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: SYSTEM_ID, isSystem: true });
      (prisma.userCategoryVisibility.upsert as jest.Mock).mockResolvedValue({});
      mockRequest.params = { id: SYSTEM_ID };
      mockRequest.body = { hidden: false };

      await CategoryController.setVisibility(mockRequest, mockReply);

      expect(prisma.userCategoryVisibility.upsert).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });
  });
});
