import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { institutionSyncService } from './institution-sync.service';

const RENAMERS = ['core-finance-service'];

const renameParamsSchema = z.object({ id: z.string().uuid() });
const renameBodySchema = z.object({
  userId: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
});

export async function internalInstitutionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken(RENAMERS));

  typedApp.patch('/:id', {
    schema: { params: renameParamsSchema, body: renameBodySchema },
  }, async (request, reply) => {
    await institutionSyncService.rename(request.body.userId, request.params.id, request.body.name);
    return reply.status(204).send();
  });
}
