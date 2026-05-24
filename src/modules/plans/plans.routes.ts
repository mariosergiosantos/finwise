import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { plansController } from './plans.controller';
import {
  createPlanSchema,
  updatePlanSchema,
  updatePlanStatusSchema,
  planFeaturesSchema,
  planIdParamSchema,
} from './plans.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';
import { z } from 'zod';

const planResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  price: z.number(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
  features: z.array(z.object({
    id: z.string(),
    planId: z.string(),
    featureKey: z.string(),
    limit: z.number().nullable(),
    createdAt: z.date(),
  })),
});

export async function plansRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Planos'],
      summary: 'Listar todos os planos',
      security: [{ bearerAuth: [] }],
    },
  }, plansController.list.bind(plansController));

  server.get('/:id', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Planos'],
      summary: 'Buscar plano por ID',
      security: [{ bearerAuth: [] }],
      params: planIdParamSchema,
    },
  }, plansController.get.bind(plansController));

  server.post('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Planos'],
      summary: 'Criar novo plano',
      security: [{ bearerAuth: [] }],
      body: createPlanSchema,
    },
  }, plansController.create.bind(plansController));

  server.put('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Planos'],
      summary: 'Editar plano',
      security: [{ bearerAuth: [] }],
      params: planIdParamSchema,
      body: updatePlanSchema,
    },
  }, plansController.update.bind(plansController));

  server.patch('/:id/status', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Planos'],
      summary: 'Ativar ou desativar plano',
      security: [{ bearerAuth: [] }],
      params: planIdParamSchema,
      body: updatePlanStatusSchema,
    },
  }, plansController.updateStatus.bind(plansController));

  server.put('/:id/features', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Planos'],
      summary: 'Substituir features do plano (operação atômica)',
      security: [{ bearerAuth: [] }],
      params: planIdParamSchema,
      body: planFeaturesSchema,
    },
  }, plansController.replaceFeatures.bind(plansController));
}
