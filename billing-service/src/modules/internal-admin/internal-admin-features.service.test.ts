jest.mock('../../lib/prisma', () => ({
  prisma: {
    feature: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

import { FeatureType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { InternalAdminFeaturesService } from './internal-admin-features.service';

const makeFeature = (overrides: Record<string, unknown> = {}) => ({
  id: 'feature-1',
  key: 'ai_categorization',
  label: 'Categorização com IA',
  description: null,
  type: FeatureType.BOOLEAN,
  unit: null,
  sortOrder: 0,
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-02T00:00:00.000Z'),
  ...overrides,
});

describe('InternalAdminFeaturesService', () => {
  const service = new InternalAdminFeaturesService();

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('list', () => {
    it('lists features ordered by sortOrder and serializes dates to ISO strings', async () => {
      (prisma.feature.findMany as jest.Mock).mockResolvedValue([makeFeature()]);

      const result = await service.list();

      expect(prisma.feature.findMany).toHaveBeenCalledWith({ orderBy: { sortOrder: 'asc' } });
      expect(result).toEqual([
        {
          id: 'feature-1',
          key: 'ai_categorization',
          label: 'Categorização com IA',
          description: null,
          type: FeatureType.BOOLEAN,
          unit: null,
          sortOrder: 0,
          createdAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-01-02T00:00:00.000Z',
        },
      ]);
    });

    it('returns an empty array when there are no features', async () => {
      (prisma.feature.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.list();

      expect(result).toEqual([]);
    });
  });

  describe('create', () => {
    it('creates a BOOLEAN feature with default description, unit and sortOrder', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.feature.create as jest.Mock).mockResolvedValue(makeFeature());

      const result = await service.create({
        key: 'ai_categorization',
        label: 'Categorização com IA',
        type: FeatureType.BOOLEAN,
      });

      expect(prisma.feature.findUnique).toHaveBeenCalledWith({ where: { key: 'ai_categorization' } });
      expect(prisma.feature.create).toHaveBeenCalledWith({
        data: {
          key: 'ai_categorization',
          label: 'Categorização com IA',
          description: null,
          type: FeatureType.BOOLEAN,
          unit: null,
          sortOrder: 0,
        },
      });
      expect(result.id).toBe('feature-1');
      expect(result.createdAt).toBe('2024-01-01T00:00:00.000Z');
    });

    it('creates a LIMIT feature with explicit description, unit and sortOrder', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(null);
      const created = makeFeature({
        id: 'feature-2',
        key: 'transactions_limit',
        label: 'Limite de transações',
        description: 'Transações por mês',
        type: FeatureType.LIMIT,
        unit: 'transações/mês',
        sortOrder: 5,
      });
      (prisma.feature.create as jest.Mock).mockResolvedValue(created);

      const result = await service.create({
        key: 'transactions_limit',
        label: 'Limite de transações',
        description: 'Transações por mês',
        type: FeatureType.LIMIT,
        unit: 'transações/mês',
        sortOrder: 5,
      });

      expect(prisma.feature.create).toHaveBeenCalledWith({
        data: {
          key: 'transactions_limit',
          label: 'Limite de transações',
          description: 'Transações por mês',
          type: FeatureType.LIMIT,
          unit: 'transações/mês',
          sortOrder: 5,
        },
      });
      expect(result.type).toBe(FeatureType.LIMIT);
      expect(result.unit).toBe('transações/mês');
      expect(result.sortOrder).toBe(5);
    });

    it('throws 409 when a feature with the same key already exists', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(makeFeature());

      await expect(service.create({
        key: 'ai_categorization',
        label: 'Duplicada',
        type: FeatureType.BOOLEAN,
      })).rejects.toMatchObject({
        statusCode: 409,
        message: 'Já existe uma feature com essa key.',
      });
      expect(prisma.feature.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates only the provided fields', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValueOnce(makeFeature());
      const updated = makeFeature({ label: 'Novo label', sortOrder: 2 });
      (prisma.feature.update as jest.Mock).mockResolvedValue(updated);

      const result = await service.update('feature-1', { label: 'Novo label', sortOrder: 2 });

      expect(prisma.feature.findUnique).toHaveBeenCalledWith({ where: { id: 'feature-1' } });
      expect(prisma.feature.update).toHaveBeenCalledWith({
        where: { id: 'feature-1' },
        data: { label: 'Novo label', sortOrder: 2 },
      });
      expect(result.label).toBe('Novo label');
      expect(result.sortOrder).toBe(2);
    });

    it('updates the key when it differs from the existing one and is not taken', async () => {
      (prisma.feature.findUnique as jest.Mock)
        .mockResolvedValueOnce(makeFeature({ key: 'old_key' }))
        .mockResolvedValueOnce(null);
      const updated = makeFeature({ key: 'new_key' });
      (prisma.feature.update as jest.Mock).mockResolvedValue(updated);

      const result = await service.update('feature-1', { key: 'new_key' });

      expect(prisma.feature.findUnique).toHaveBeenNthCalledWith(1, { where: { id: 'feature-1' } });
      expect(prisma.feature.findUnique).toHaveBeenNthCalledWith(2, { where: { key: 'new_key' } });
      expect(prisma.feature.update).toHaveBeenCalledWith({
        where: { id: 'feature-1' },
        data: { key: 'new_key' },
      });
      expect(result.key).toBe('new_key');
    });

    it('does not check key uniqueness when the key is unchanged', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValueOnce(makeFeature({ key: 'same_key' }));
      (prisma.feature.update as jest.Mock).mockResolvedValue(makeFeature({ key: 'same_key', label: 'Atualizado' }));

      await service.update('feature-1', { key: 'same_key', label: 'Atualizado' });

      expect(prisma.feature.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.feature.update).toHaveBeenCalledWith({
        where: { id: 'feature-1' },
        data: { key: 'same_key', label: 'Atualizado' },
      });
    });

    it('updates the type field', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValueOnce(makeFeature({ type: FeatureType.BOOLEAN }));
      (prisma.feature.update as jest.Mock).mockResolvedValue(makeFeature({ type: FeatureType.LIMIT }));

      const result = await service.update('feature-1', { type: FeatureType.LIMIT });

      expect(prisma.feature.update).toHaveBeenCalledWith({
        where: { id: 'feature-1' },
        data: { type: FeatureType.LIMIT },
      });
      expect(result.type).toBe(FeatureType.LIMIT);
    });

    it('allows clearing description and unit by passing null', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValueOnce(makeFeature());
      (prisma.feature.update as jest.Mock).mockResolvedValue(makeFeature({ description: null, unit: null }));

      await service.update('feature-1', { description: null, unit: null });

      expect(prisma.feature.update).toHaveBeenCalledWith({
        where: { id: 'feature-1' },
        data: { description: null, unit: null },
      });
    });

    it('throws 404 when updating a non-existent feature', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.update('missing', { label: 'X' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Feature não encontrada.',
      });
      expect(prisma.feature.update).not.toHaveBeenCalled();
    });

    it('throws 409 when the new key already belongs to another feature', async () => {
      (prisma.feature.findUnique as jest.Mock)
        .mockResolvedValueOnce(makeFeature({ key: 'old_key' }))
        .mockResolvedValueOnce(makeFeature({ id: 'feature-2', key: 'taken_key' }));

      await expect(service.update('feature-1', { key: 'taken_key' })).rejects.toMatchObject({
        statusCode: 409,
        message: 'Já existe uma feature com essa key.',
      });
      expect(prisma.feature.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes an existing feature', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(makeFeature());
      (prisma.feature.delete as jest.Mock).mockResolvedValue(makeFeature());

      await service.remove('feature-1');

      expect(prisma.feature.findUnique).toHaveBeenCalledWith({ where: { id: 'feature-1' } });
      expect(prisma.feature.delete).toHaveBeenCalledWith({ where: { id: 'feature-1' } });
    });

    it('throws 404 when removing a non-existent feature', async () => {
      (prisma.feature.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Feature não encontrada.',
      });
      expect(prisma.feature.delete).not.toHaveBeenCalled();
    });
  });
});
