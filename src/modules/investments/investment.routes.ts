import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { InvestmentController } from './investment.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { listInvestmentsSchema, investmentSchema, updateInvestmentSchema } from './investment.schema';
import { idParamSchema } from '../../lib/schemas';

export async function investmentRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Investments'],
      summary: 'Listar investimentos',
      description: 'Retorna investimentos do usuário com filtros.',
      security: [{ bearerAuth: [] }],
      querystring: listInvestmentsSchema
    }
  }, InvestmentController.list);

  typedApp.get('/summary', {
    schema: {
      tags: ['Investments'],
      summary: 'Resumo de investimentos',
      description: 'Retorna totais consolidados e breakdown por tipo de investimento.',
      security: [{ bearerAuth: [] }],
    }
  }, InvestmentController.summary);

  typedApp.get('/:id', {
    schema: {
      tags: ['Investments'],
      summary: 'Buscar investimento por ID',
      security: [{ bearerAuth: [] }],
      params: idParamSchema
    }
  }, InvestmentController.getById);

  typedApp.post('/', {
    schema: {
      tags: ['Investments'],
      summary: 'Criar investimento',
      description: 'Registra um novo investimento para o usuário.',
      security: [{ bearerAuth: [] }],
      body: investmentSchema
    }
  }, InvestmentController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Investments'],
      summary: 'Atualizar investimento',
      security: [{ bearerAuth: [] }],
      params: idParamSchema,
      body: updateInvestmentSchema
    }
  }, InvestmentController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Investments'],
      summary: 'Excluir investimento',
      security: [{ bearerAuth: [] }],
      params: idParamSchema,
      body: z.any().optional(),
    }
  }, InvestmentController.delete);
}
