import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { BudgetController } from './budget.controller';
import { listBudgetsQuerySchema, upsertBudgetSchema } from './budget.schema';

export async function budgetRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Budgets'],
      summary: 'Listar orcamentos vigentes no mes (padrao: o atual)',
      security: [{ bearerAuth: [] }],
      querystring: listBudgetsQuerySchema,
    },
  }, BudgetController.list);

  typedApp.post('/upsert', {
    schema: {
      tags: ['Budgets'],
      summary: 'Criar ou atualizar orcamento',
      security: [{ bearerAuth: [] }],
      body: upsertBudgetSchema,
    },
  }, BudgetController.upsert);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Budgets'],
      summary: 'Excluir orcamento',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, BudgetController.delete);
}
