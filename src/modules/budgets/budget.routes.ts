import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BudgetController } from './budget.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { upsertBudgetSchema, budgetParamsSchema } from './budget.schema';

export async function budgetRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Budgets'],
      summary: 'Listar orçamentos',
      security: [{ bearerAuth: [] }],
    }
  }, BudgetController.list);

  typedApp.post('/upsert', {
    schema: {
      tags: ['Budgets'],
      summary: 'Criar ou atualizar orçamento',
      security: [{ bearerAuth: [] }],
      body: upsertBudgetSchema
    }
  }, BudgetController.upsert);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Budgets'],
      summary: 'Excluir orçamento',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    }
  }, BudgetController.delete);
}
