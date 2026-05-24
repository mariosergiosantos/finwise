import { InstitutionController } from './institution.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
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

const INST_ID    = '550e8400-e29b-41d4-a716-446655440010';
const PROD_ID    = '550e8400-e29b-41d4-a716-446655440011';
const USER_ID    = 'user-1';

const mockInstitution = { id: INST_ID, name: 'Nubank', sigla: 'NU', color: '#6366f1', userId: USER_ID, products: [] };
const mockProduct     = { id: PROD_ID, institutionId: INST_ID, type: 'bank', nickname: null };

describe('InstitutionController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply   = createMockReply();
  });

  describe('list', () => {
    it('should return all institutions with products', async () => {
      (prisma.institution.findMany as jest.Mock).mockResolvedValue([mockInstitution]);
      await InstitutionController.list(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith([mockInstitution]);
    });
  });

  describe('create', () => {
    it('should create institution without type and return 201', async () => {
      (prisma.institution.create as jest.Mock).mockResolvedValue(mockInstitution);
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await InstitutionController.create(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockInstitution);
    });

    it('should return 409 on P2002', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await InstitutionController.create(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should rethrow unexpected errors', async () => {
      (prisma.institution.create as jest.Mock).mockRejectedValue(new Error('db failure'));
      mockRequest.body = { name: 'Nubank', sigla: 'NU', color: '#6366f1' };
      await expect(InstitutionController.create(mockRequest, mockReply)).rejects.toThrow('db failure');
    });
  });

  describe('update', () => {
    it('should update and return institution', async () => {
      (prisma.institution.update as jest.Mock).mockResolvedValue({ ...mockInstitution, name: 'XP' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'XP' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ name: 'XP' }));
    });

    it('should return 404 on P2025', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue({ code: 'P2025' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'X' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should return 409 on P2002', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue({ code: 'P2002' });
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'Nubank' };
      await InstitutionController.update(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should rethrow unexpected errors', async () => {
      (prisma.institution.update as jest.Mock).mockRejectedValue(new Error('unexpected'));
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { name: 'X' };
      await expect(InstitutionController.update(mockRequest, mockReply)).rejects.toThrow('unexpected');
    });
  });

  describe('delete', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID };
      await InstitutionController.delete(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should delete and return 204', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institution.delete as jest.Mock).mockResolvedValue({});
      mockRequest.params = { id: INST_ID };
      await InstitutionController.delete(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });
  });

  describe('createProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { type: 'bank' };
      await InstitutionController.createProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should create product and return 201', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.create as jest.Mock).mockResolvedValue(mockProduct);
      mockRequest.params = { id: INST_ID };
      mockRequest.body   = { type: 'bank' };
      await InstitutionController.createProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockProduct);
    });
  });

  describe('updateProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      mockRequest.body   = { type: 'broker' };
      await InstitutionController.updateProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should update product and return it', async () => {
      const updated = { ...mockProduct, type: 'broker' };
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.update as jest.Mock).mockResolvedValue(updated);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      mockRequest.body   = { type: 'broker' };
      await InstitutionController.updateProduct(mockRequest, mockReply);
      expect(mockReply.send).toHaveBeenCalledWith(updated);
    });
  });

  describe('deleteProduct', () => {
    it('should return 404 when institution not found', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      await InstitutionController.deleteProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should delete product and return 204', async () => {
      (prisma.institution.findFirst as jest.Mock).mockResolvedValue(mockInstitution);
      (prisma.institutionProduct.delete as jest.Mock).mockResolvedValue({});
      mockRequest.params = { id: INST_ID, productId: PROD_ID };
      await InstitutionController.deleteProduct(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });
  });
});
