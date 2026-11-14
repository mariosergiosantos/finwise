import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { RecurringController } from './recurring.controller';
import { createRecurringSchema, recurringParamsSchema, updateRecurringSchema } from './recurring.schema';

/**
 * Registrado em `/transactions/recurring`: o prefixo `/transactions` ja e roteado pelo gateway
 * para este servico, entao nao ha rota nova a configurar no Nginx.
 */
export async function recurringRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Recurring'],
      summary: 'Listar lancamentos fixos e parcelados',
      security: [{ bearerAuth: [] }],
    },
  }, RecurringController.list);

  typedApp.post('/', {
    schema: {
      tags: ['Recurring'],
      summary: 'Criar lancamento fixo ou parcelado',
      description: 'Regra mensal. Com `totalInstallments` e um parcelamento (se encerra na ultima parcela). As ocorrencias com data ate hoje sao lancadas na hora; as futuras, por um job quando a data chega.',
      security: [{ bearerAuth: [] }],
      body: createRecurringSchema,
    },
  }, RecurringController.create);

  typedApp.patch('/:id', {
    schema: {
      tags: ['Recurring'],
      summary: 'Pausar ou retomar um lancamento fixo',
      security: [{ bearerAuth: [] }],
      params: recurringParamsSchema,
      body: updateRecurringSchema,
    },
  }, RecurringController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Recurring'],
      summary: 'Excluir lancamento fixo ou parcelado',
      description: 'Remove a regra; as transacoes ja lancadas continuam.',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, RecurringController.delete);
}
