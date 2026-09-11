import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FinancingController } from './financing.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  listFinancingsSchema,
  financingSchema,
  updateFinancingSchema
} from './financing.schema';
import { idParamSchema } from '../../lib/schemas';

export async function financingRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Financings'],
      summary: 'Listar financiamentos',
      description: 'Retorna financiamentos do usuário com filtros.',
      security: [{ bearerAuth: [] }],
      querystring: listFinancingsSchema
    }
  }, FinancingController.list);

  typedApp.get('/summary', {
    schema: {
      tags: ['Financings'],
      summary: 'Resumo de financiamentos',
      description: 'Retorna total de dívida, parcelas restantes e breakdown por tipo.',
      security: [{ bearerAuth: [] }],
    }
  }, FinancingController.summary);

  typedApp.get('/:id', {
    schema: {
      tags: ['Financings'],
      summary: 'Buscar financiamento por ID',
      security: [{ bearerAuth: [] }],
      params: idParamSchema
    }
  }, FinancingController.getById);

  typedApp.post('/', {
    schema: {
      tags: ['Financings'],
      summary: 'Criar financiamento',
      description: 'Registra um novo financiamento para o usuário.',
      security: [{ bearerAuth: [] }],
      body: financingSchema
    }
  }, FinancingController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Financings'],
      summary: 'Atualizar financiamento',
      security: [{ bearerAuth: [] }],
      params: idParamSchema,
      body: updateFinancingSchema
    }
  }, FinancingController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Financings'],
      summary: 'Excluir financiamento',
      security: [{ bearerAuth: [] }],
      params: idParamSchema,
      body: z.any().optional(),
    }
  }, FinancingController.delete);

  typedApp.post('/:id/pay', {
    schema: {
      tags: ['Financings'],
      summary: 'Pagar parcela',
      description: 'Registra o pagamento de uma parcela do financiamento.',
      security: [{ bearerAuth: [] }],
      params: idParamSchema
    }
  }, FinancingController.payInstallment);
}
