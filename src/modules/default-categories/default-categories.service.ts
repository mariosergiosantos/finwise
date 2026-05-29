import { coreFinanceClient } from '../../lib/core-finance-client';
import { logAdminAction } from '../../lib/audit';
import { CreateDefaultCategoryInput, UpdateDefaultCategoryInput } from './default-categories.schema';

export class DefaultCategoriesService {
  async listCategories(admin: { id: string; role: string }) {
    return coreFinanceClient.listSystemCategories(admin);
  }

  async getCategory(id: string, admin: { id: string; role: string }) {
    return coreFinanceClient.getSystemCategory(id, admin);
  }

  async createCategory(data: CreateDefaultCategoryInput, admin: { id: string; role: string }, ipAddress?: string) {
    const category = await coreFinanceClient.createSystemCategory(data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'default_category.created',
      targetType: 'Category',
      targetId: category.id,
      payload: { name: category.name },
      ipAddress,
    });

    return category;
  }

  async updateCategory(id: string, data: UpdateDefaultCategoryInput, admin: { id: string; role: string }, ipAddress?: string) {
    const category = await coreFinanceClient.updateSystemCategory(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'default_category.updated',
      targetType: 'Category',
      targetId: id,
      payload: data as Record<string, unknown>,
      ipAddress,
    });

    return category;
  }

  async deleteCategory(id: string, admin: { id: string; role: string }, ipAddress?: string) {
    await coreFinanceClient.deleteSystemCategory(id, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'default_category.deleted',
      targetType: 'Category',
      targetId: id,
      ipAddress,
    });
  }
}

export const defaultCategoriesService = new DefaultCategoriesService();
