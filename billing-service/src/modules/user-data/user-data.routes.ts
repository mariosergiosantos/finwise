import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { userDataService } from './user-data.service';

// So o auth-service orquestra exportacao, exclusao de conta e o fim da cobranca.
const USER_DATA_CALLERS = ['auth-service'];

const paramsSchema = z.object({ userId: z.string().uuid() });

export async function internalUserDataRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken);
  typedApp.addHook('onRequest', requireInternalIssuer(USER_DATA_CALLERS));

  typedApp.get('/:userId/export', { schema: { params: paramsSchema } }, async (request, reply) => {
    const data = await userDataService.export(request.params.userId);
    return reply.send({ service: 'billing-service', data });
  });

  typedApp.post('/:userId/cancel-subscription', {
    schema: { params: paramsSchema, body: z.any().optional() },
  }, async (request, reply) => {
    return reply.send({ service: 'billing-service', ...(await userDataService.cancelSubscription(request.params.userId)) });
  });

  typedApp.post('/:userId/leave-family', {
    schema: { params: paramsSchema, body: z.any().optional() },
  }, async (request, reply) => {
    return reply.send({ service: 'billing-service', ...(await userDataService.leaveFamily(request.params.userId)) });
  });

  typedApp.delete('/:userId', { schema: { params: paramsSchema, body: z.any().optional() } }, async (request, reply) => {
    const deleted = await userDataService.purge(request.params.userId);
    return reply.send({ service: 'billing-service', deleted });
  });
}
