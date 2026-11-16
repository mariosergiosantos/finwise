import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { investmentService } from './investment.service';

const COUNTERS = ['core-finance-service'];

const countQuerySchema = z.object({
  userId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/** O core consulta antes de excluir uma conta de investimentos: as posicoes vivem aqui. */
export async function internalInvestmentRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken(COUNTERS));

  typedApp.get('/count', {
    schema: { querystring: countQuerySchema },
  }, async (request) => {
    const { userId, accountId } = request.query;
    return { count: await investmentService.countByAccount(userId, accountId) };
  });
}
