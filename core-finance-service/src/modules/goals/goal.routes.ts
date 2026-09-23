import { FastifyInstance } from 'fastify';
import { scopeQuerySchema } from '../../lib/data-scope';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { GoalController } from './goal.controller';
import {
  createGoalContributionSchema,
  createGoalSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
} from './goal.schema';

export async function goalRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Goals'],
      summary: 'Listar metas financeiras',
      security: [{ bearerAuth: [] }],
      querystring: listGoalsQuerySchema,
    },
  }, GoalController.list);

  typedApp.get('/summary', {
    schema: {
      tags: ['Goals'],
      summary: 'Resumo consolidado das metas',
      security: [{ bearerAuth: [] }],
      querystring: scopeQuerySchema,
    },
  }, GoalController.summary);

  typedApp.get('/:id', {
    schema: {
      tags: ['Goals'],
      summary: 'Detalhar meta e seus aportes',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      querystring: scopeQuerySchema,
    },
  }, GoalController.getById);

  typedApp.post('/', {
    schema: {
      tags: ['Goals'],
      summary: 'Criar meta financeira',
      security: [{ bearerAuth: [] }],
      body: createGoalSchema,
    },
  }, GoalController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Goals'],
      summary: 'Atualizar meta financeira',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: updateGoalSchema,
    },
  }, GoalController.update);

  typedApp.post('/:id/complete', {
    schema: {
      tags: ['Goals'],
      summary: 'Concluir meta manualmente',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, GoalController.complete);

  typedApp.post('/:id/archive', {
    schema: {
      tags: ['Goals'],
      summary: 'Arquivar meta',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, GoalController.archive);

  typedApp.post('/:id/unarchive', {
    schema: {
      tags: ['Goals'],
      summary: 'Reativar meta arquivada',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, GoalController.unarchive);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Goals'],
      summary: 'Excluir meta e seus aportes',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, GoalController.delete);

  typedApp.post('/:id/contributions', {
    schema: {
      tags: ['Goals'],
      summary: 'Registrar aporte manual na meta',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: createGoalContributionSchema,
    },
  }, GoalController.addContribution);

  typedApp.delete('/:id/contributions/:contributionId', {
    schema: {
      tags: ['Goals'],
      summary: 'Excluir aporte manual da meta',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid(), contributionId: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, GoalController.deleteContribution);
}
