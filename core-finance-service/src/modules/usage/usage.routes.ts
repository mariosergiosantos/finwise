import type { FastifyInstance } from 'fastify';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { usageService } from './usage.service';

export async function usageRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJWT);

  app.get('/', {
    schema: {
      tags: ['Usage'],
      summary: 'Uso dos recursos limitados pelo plano',
      description: 'Retorna quanto o usuario ja usa de transacoes no mes, orcamentos, contas e metas, '
        + 'contado do mesmo jeito que os limites do plano.',
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await usageService.get(userId));
  });
}
