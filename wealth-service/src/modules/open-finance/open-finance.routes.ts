import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { deletePositionsQuerySchema, syncPositionsSchema } from './open-finance.schema';
import { openFinancePositionsService } from './open-finance.service';

const POSITION_WRITERS = ['core-finance-service'];

export async function internalOpenFinanceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken(POSITION_WRITERS));

  typedApp.post('/positions', {
    schema: { body: syncPositionsSchema },
  }, async (request, reply) => {
    await openFinancePositionsService.sync(request.body);
    return reply.status(204).send();
  });

  typedApp.post('/positions/detach', {
    schema: { body: deletePositionsQuerySchema },
  }, async (request, reply) => {
    const { userId, connectionId } = request.body;
    await openFinancePositionsService.detach(userId, connectionId);
    return reply.status(204).send();
  });

  typedApp.delete('/positions', {
    schema: { querystring: deletePositionsQuerySchema, body: z.any().optional() },
  }, async (request, reply) => {
    const { userId, connectionId } = request.query;
    await openFinancePositionsService.delete(userId, connectionId);
    return reply.status(204).send();
  });
}
