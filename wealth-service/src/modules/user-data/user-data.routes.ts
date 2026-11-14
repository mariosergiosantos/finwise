import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { userDataService } from './user-data.service';

// So o auth-service orquestra exportacao e eliminacao de conta.
const USER_DATA_CALLERS = ['auth-service'];

const paramsSchema = z.object({ userId: z.string().uuid() });

export async function internalUserDataRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken(USER_DATA_CALLERS));

  typedApp.get('/:userId/export', { schema: { params: paramsSchema } }, async (request, reply) => {
    const data = await userDataService.export(request.params.userId);
    return reply.send({ service: 'wealth-service', data });
  });

  typedApp.delete('/:userId', { schema: { params: paramsSchema, body: z.any().optional() } }, async (request, reply) => {
    const deleted = await userDataService.purge(request.params.userId);
    return reply.send({ service: 'wealth-service', deleted });
  });
}
