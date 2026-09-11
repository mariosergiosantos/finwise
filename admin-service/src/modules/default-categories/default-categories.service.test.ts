jest.mock('../../lib/core-finance-client', () => ({
  coreFinanceClient: {
    listSystemCategories: jest.fn(),
    getSystemCategory: jest.fn(),
    createSystemCategory: jest.fn(),
    updateSystemCategory: jest.fn(),
    deleteSystemCategory: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({ logAdminAction: jest.fn() }));

import { coreFinanceClient } from '../../lib/core-finance-client';
import { logAdminAction } from '../../lib/audit';
import { DefaultCategoriesService } from './default-categories.service';

const service = new DefaultCategoriesService();
const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => jest.resetAllMocks());

describe('DefaultCategoriesService', () => {
  it('listCategories delega ao core-finance', async () => {
    (coreFinanceClient.listSystemCategories as jest.Mock).mockResolvedValue([{ id: 'c1' }]);
    expect(await service.listCategories(admin)).toEqual([{ id: 'c1' }]);
    expect(coreFinanceClient.listSystemCategories).toHaveBeenCalledWith(admin);
  });

  it('getCategory delega ao core-finance', async () => {
    (coreFinanceClient.getSystemCategory as jest.Mock).mockResolvedValue({ id: 'c1' });
    expect(await service.getCategory('c1', admin)).toEqual({ id: 'c1' });
    expect(coreFinanceClient.getSystemCategory).toHaveBeenCalledWith('c1', admin);
  });

  it('createCategory cria e registra auditoria', async () => {
    (coreFinanceClient.createSystemCategory as jest.Mock).mockResolvedValue({ id: 'c1', name: 'Casa' });
    const result = await service.createCategory({ name: 'Casa' } as any, admin, '1.1.1.1');
    expect(result).toEqual({ id: 'c1', name: 'Casa' });
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'default_category.created', targetId: 'c1', payload: { name: 'Casa' }, ipAddress: '1.1.1.1',
    }));
  });

  it('updateCategory atualiza e registra auditoria', async () => {
    (coreFinanceClient.updateSystemCategory as jest.Mock).mockResolvedValue({ id: 'c1' });
    await service.updateCategory('c1', { name: 'Novo' } as any, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'default_category.updated', targetId: 'c1' }));
  });

  it('deleteCategory remove e registra auditoria', async () => {
    (coreFinanceClient.deleteSystemCategory as jest.Mock).mockResolvedValue(undefined);
    await service.deleteCategory('c1', admin, '2.2.2.2');
    expect(coreFinanceClient.deleteSystemCategory).toHaveBeenCalledWith('c1', admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'default_category.deleted', targetId: 'c1' }));
  });
});
