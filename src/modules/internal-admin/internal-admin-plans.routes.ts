import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { internalAdminPlansService } from './internal-admin-plans.service';
import {
  createPlanBodySchema,
  planFeaturesBodySchema,
  planIdParamsSchema,
  planResponseSchema,
  plansListResponseSchema,
  updatePlanBodySchema,
  updatePlanStatusBodySchema,
} from './internal-admin-plans.schema';

export async function internalAdminPlansRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Listar todos os planos',
      description: 'Retorna todos os planos incluindo inativos.',
      response: { 200: plansListResponseSchema },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (_request, reply) => {
    const plans = await internalAdminPlansService.listPlans();
    return reply.send(plans);
  });

  typedApp.get('/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Obter plano por ID',
      params: planIdParamsSchema,
      response: {
        200: planResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const plan = await internalAdminPlansService.getPlanById(request.params.id);
    return reply.send(plan);
  });

  typedApp.post('/', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Criar plano',
      body: createPlanBodySchema,
      response: {
        201: planResponseSchema,
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const plan = await internalAdminPlansService.createPlan(request.body);
    return reply.status(201).send(plan);
  });

  typedApp.put('/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar plano',
      params: planIdParamsSchema,
      body: updatePlanBodySchema,
      response: {
        200: planResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const plan = await internalAdminPlansService.updatePlan(request.params.id, request.body);
    return reply.send(plan);
  });

  typedApp.patch('/:id/status', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar status do plano',
      params: planIdParamsSchema,
      body: updatePlanStatusBodySchema,
      response: {
        200: planResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const plan = await internalAdminPlansService.updatePlanStatus(
      request.params.id,
      request.body.isActive,
    );
    return reply.send(plan);
  });

  typedApp.put('/:id/features', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Substituir features do plano (replace atômico)',
      params: planIdParamsSchema,
      body: planFeaturesBodySchema,
      response: {
        200: planResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const plan = await internalAdminPlansService.replacePlanFeatures(
      request.params.id,
      request.body.features,
    );
    return reply.send(plan);
  });
}
