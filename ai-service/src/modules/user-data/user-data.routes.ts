import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { userDataService } from './user-data.service';

// So o auth-service orquestra exportacao e eliminacao de conta.
const USER_DATA_CALLERS = ['auth-service'];

const paramsSchema = z.object({ userId: z.string().uuid() });

export async function userDataRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/users/:userId/export', {
    preHandler: [verifyServiceToken, requireInternalIssuer(USER_DATA_CALLERS)],
    schema: { tags: ['Internal - User data'], params: paramsSchema },
  }, async (request, reply) => {
    const data = await userDataService.export(request.params.userId);
    return reply.send({ service: 'ai-service', data });
  });

  typedApp.delete('/users/:userId', {
    preHandler: [verifyServiceToken, requireInternalIssuer(USER_DATA_CALLERS)],
    schema: { tags: ['Internal - User data'], params: paramsSchema, body: z.any().optional() },
  }, async (request, reply) => {
    const deleted = await userDataService.purge(request.params.userId);
    return reply.send({ service: 'ai-service', deleted });
  });
}
