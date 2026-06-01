import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { featuresController } from './features.controller';
import { createFeatureSchema, updateFeatureSchema, featureIdParamSchema } from './features.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';

export async function featuresRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/', {
    preHandler: [verifyAdminJWT],
    schema: { tags: ['Features'], summary: 'Listar catálogo de features', security: [{ bearerAuth: [] }] },
  }, featuresController.list.bind(featuresController));

  server.post('/', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Criar feature', security: [{ bearerAuth: [] }], body: createFeatureSchema },
  }, featuresController.create.bind(featuresController));

  server.put('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Atualizar feature', security: [{ bearerAuth: [] }], params: featureIdParamSchema, body: updateFeatureSchema },
  }, featuresController.update.bind(featuresController));

  server.delete('/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: { tags: ['Features'], summary: 'Excluir feature', security: [{ bearerAuth: [] }], params: featureIdParamSchema },
  }, featuresController.remove.bind(featuresController));
}
