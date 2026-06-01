import { FeatureType } from '@prisma/client';
import { prisma } from '../../lib/prisma';

function serializeFeature(f: {
  id: string; key: string; label: string; description: string | null;
  type: FeatureType; unit: string | null; sortOrder: number;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: f.id,
    key: f.key,
    label: f.label,
    description: f.description,
    type: f.type,
    unit: f.unit,
    sortOrder: f.sortOrder,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

export class InternalAdminFeaturesService {
  async list() {
    const features = await prisma.feature.findMany({ orderBy: { sortOrder: 'asc' } });
    return features.map(serializeFeature);
  }

  async create(data: {
    key: string; label: string; description?: string;
    type: FeatureType; unit?: string; sortOrder?: number;
  }) {
    const existing = await prisma.feature.findUnique({ where: { key: data.key } });
    if (existing) {
      throw Object.assign(new Error('Já existe uma feature com essa key.'), { statusCode: 409 });
    }
    const feature = await prisma.feature.create({
      data: {
        key: data.key,
        label: data.label,
        description: data.description ?? null,
        type: data.type,
        unit: data.unit ?? null,
        sortOrder: data.sortOrder ?? 0,
      },
    });
    return serializeFeature(feature);
  }

  async update(id: string, data: {
    key?: string; label?: string; description?: string | null;
    type?: FeatureType; unit?: string | null; sortOrder?: number;
  }) {
    const existing = await prisma.feature.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Feature não encontrada.'), { statusCode: 404 });
    }
    if (data.key && data.key !== existing.key) {
      const dup = await prisma.feature.findUnique({ where: { key: data.key } });
      if (dup) throw Object.assign(new Error('Já existe uma feature com essa key.'), { statusCode: 409 });
    }
    const feature = await prisma.feature.update({
      where: { id },
      data: {
        ...(data.key !== undefined && { key: data.key }),
        ...(data.label !== undefined && { label: data.label }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.type !== undefined && { type: data.type }),
        ...(data.unit !== undefined && { unit: data.unit }),
        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
      },
    });
    return serializeFeature(feature);
  }

  async remove(id: string) {
    const existing = await prisma.feature.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Feature não encontrada.'), { statusCode: 404 });
    }
    // Cascade remove os vínculos PlanFeature automaticamente (onDelete: Cascade)
    await prisma.feature.delete({ where: { id } });
  }
}

export const internalAdminFeaturesService = new InternalAdminFeaturesService();
