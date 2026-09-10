import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { internalAdminFeaturesService } from './internal-admin-features.service';
import {
  createFeatureBodySchema,
  updateFeatureBodySchema,
  featureIdParamsSchema,
  featureResponseSchema,
  featuresListResponseSchema,
} from './internal-admin-features.schema';

export async function internalAdminFeaturesRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/features', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Listar catálogo de features',
      response: { 200: featuresListResponseSchema },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (_request, reply) => {
    const features = await internalAdminFeaturesService.list();
    return reply.send(features);
  });

  typedApp.post('/features', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Criar feature no catálogo',
      body: createFeatureBodySchema,
      response: { 201: featureResponseSchema, 409: z.object({ message: z.string() }) },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const feature = await internalAdminFeaturesService.create(request.body);
    return reply.status(201).send(feature);
  });

  typedApp.put('/features/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar feature do catálogo',
      params: featureIdParamsSchema,
      body: updateFeatureBodySchema,
      response: {
        200: featureResponseSchema,
        404: z.object({ message: z.string() }),
        409: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const feature = await internalAdminFeaturesService.update(request.params.id, request.body);
    return reply.send(feature);
  });

  typedApp.delete('/features/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Excluir feature do catálogo',
      params: featureIdParamsSchema,
      response: { 204: z.null(), 404: z.object({ message: z.string() }) },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    await internalAdminFeaturesService.remove(request.params.id);
    return reply.status(204).send(null);
  });
}
