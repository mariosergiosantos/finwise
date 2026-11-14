import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { internalUserDataService } from './internal-user-data.service';

// So o auth-service orquestra exportacao e eliminacao de conta: nenhum outro servico (nem um
// token interno valido de outro emissor) pode pedir ou apagar os dados de um usuario.
const USER_DATA_CALLERS = ['auth-service'];

const paramsSchema = z.object({ userId: z.string().uuid() });

export async function internalUserDataRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/:userId/export', {
    schema: { params: paramsSchema },
    preHandler: [verifyServiceToken, requireInternalIssuer(USER_DATA_CALLERS)],
  }, async (request, reply) => {
    const data = await internalUserDataService.export(request.params.userId);
    return reply.send({ service: 'core-finance-service', data });
  });

  typedApp.delete('/:userId', {
    schema: { params: paramsSchema, body: z.any().optional() },
    preHandler: [verifyServiceToken, requireInternalIssuer(USER_DATA_CALLERS)],
  }, async (request, reply) => {
    const deleted = await internalUserDataService.purge(request.params.userId);
    return reply.send({ service: 'core-finance-service', deleted });
  });
}
