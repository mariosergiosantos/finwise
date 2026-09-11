jest.mock('./institution.service', () => ({
  __mockService: {
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    createProduct: jest.fn(),
    updateProduct: jest.fn(),
    deleteProduct: jest.fn(),
  },
  InstitutionService: jest.fn().mockImplementation(() => ({
    findAll: (jest.requireMock('./institution.service') as any).__mockService.findAll,
    create: (jest.requireMock('./institution.service') as any).__mockService.create,
    update: (jest.requireMock('./institution.service') as any).__mockService.update,
    delete: (jest.requireMock('./institution.service') as any).__mockService.delete,
    createProduct: (jest.requireMock('./institution.service') as any).__mockService.createProduct,
    updateProduct: (jest.requireMock('./institution.service') as any).__mockService.updateProduct,
    deleteProduct: (jest.requireMock('./institution.service') as any).__mockService.deleteProduct,
  })),
}));

import { InstitutionController } from './institution.controller';
const { __mockService: serviceMock } = jest.requireMock('./institution.service') as {
  __mockService: {
    findAll: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    createProduct: jest.Mock;
    updateProduct: jest.Mock;
    deleteProduct: jest.Mock;
  };
};

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
}

describe('InstitutionController', () => {
  const validInstitutionId = '123e4567-e89b-12d3-a456-426614174000';
  const validProductId = '123e4567-e89b-12d3-a456-426614174001';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 409 on unique constraint violation', async () => {
    serviceMock.create.mockRejectedValue({ code: 'P2002' });
    const reply = createReply();

    await InstitutionController.create(
      {
        body: { name: 'XP', sigla: 'XP', color: '#000000' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(409);
    expect(reply.send).toHaveBeenCalledWith({
      message: 'Institution already exists for this user',
    });
  });

  it('should list institutions', async () => {
    serviceMock.findAll.mockResolvedValue([{ id: 'inst-1' }]);
    const reply = createReply();

    await InstitutionController.list({ user: { sub: 'user-1' } } as any, reply as any);

    expect(reply.send).toHaveBeenCalledWith([{ id: 'inst-1' }]);
  });

  it('should create an institution', async () => {
    serviceMock.create.mockResolvedValue({ id: 'inst-1' });
    const reply = createReply();

    await InstitutionController.create(
      {
        body: { name: 'XP', sigla: 'XP', color: '#000000' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(201);
    expect(reply.send).toHaveBeenCalledWith({ id: 'inst-1' });
  });

  it('should return 204 when deleting an institution succeeds', async () => {
    serviceMock.delete.mockResolvedValue({ ok: true });
    const reply = createReply();

    await InstitutionController.delete(
      { params: { id: validInstitutionId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('should return 404 when deleting a missing institution', async () => {
    serviceMock.delete.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InstitutionController.delete(
      { params: { id: validInstitutionId }, user: { sub: 'user-1' } } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should return 404 when institution update target is missing', async () => {
    serviceMock.update.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InstitutionController.update(
      {
        params: { id: validInstitutionId },
        body: { color: '#111111' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Institution not found' });
  });

  it('should update an institution', async () => {
    serviceMock.update.mockResolvedValue({ id: 'inst-1' });
    const reply = createReply();

    await InstitutionController.update(
      {
        params: { id: validInstitutionId },
        body: { color: '#111111' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'inst-1' });
  });

  it('should return 404 when institution product parent is missing on create', async () => {
    serviceMock.createProduct.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InstitutionController.createProduct(
      {
        params: { id: validInstitutionId },
        body: { type: 'credit_card', nickname: 'Black' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should create a product for an institution', async () => {
    serviceMock.createProduct.mockResolvedValue({ ok: true, product: { id: 'prod-1' } });
    const reply = createReply();

    await InstitutionController.createProduct(
      {
        params: { id: validInstitutionId },
        body: { type: 'credit_card', nickname: 'Black' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(201);
    expect(reply.send).toHaveBeenCalledWith({ id: 'prod-1' });
  });

  it('should return 404 when updating a missing product', async () => {
    serviceMock.updateProduct.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InstitutionController.updateProduct(
      {
        params: { id: validInstitutionId, productId: validProductId },
        body: { nickname: 'Roxo' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });

  it('should update an institution product', async () => {
    serviceMock.updateProduct.mockResolvedValue({ ok: true, product: { id: 'prod-1' } });
    const reply = createReply();

    await InstitutionController.updateProduct(
      {
        params: { id: validInstitutionId, productId: validProductId },
        body: { nickname: 'Roxo' },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.send).toHaveBeenCalledWith({ id: 'prod-1' });
  });

  it('should return 204 when deleting a product succeeds', async () => {
    serviceMock.deleteProduct.mockResolvedValue({ ok: true });
    const reply = createReply();

    await InstitutionController.deleteProduct(
      {
        params: {
          id: validInstitutionId,
          productId: validProductId,
        },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('should return 404 when deleting a missing product', async () => {
    serviceMock.deleteProduct.mockResolvedValue({ notFound: true });
    const reply = createReply();

    await InstitutionController.deleteProduct(
      {
        params: {
          id: validInstitutionId,
          productId: validProductId,
        },
        user: { sub: 'user-1' },
      } as any,
      reply as any,
    );

    expect(reply.status).toHaveBeenCalledWith(404);
  });
});
