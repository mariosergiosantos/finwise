import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { TransactionController } from './transaction.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { listTransactionsSchema, transactionSchema, updateTransactionSchema, bulkTransactionSchema } from './transaction.schema';
import { checkFeature } from '../../middlewares/check-feature';
import { FEATURE_KEYS } from '../../lib/feature-keys';

export async function transactionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Configura interceptação via Owner-Only access
  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Transactions'],
      summary: 'Listar transações',
      description: 'Retorna transações do usuário com filtros e paginação.',
      security: [{ bearerAuth: [] }],
      querystring: listTransactionsSchema
    }
  }, TransactionController.list);

  typedApp.post('/upload', {
    preHandler: [checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)],
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 hour'
      }
    },
    schema: {
      tags: ['Transactions'],
      summary: 'Upload de extrato/fatura',
      description: '**Requer plano Pro ou Família.** Envia PDF/CSV para extração e categorização via IA. Rate limit: 10 req/hora.',
      security: [{ bearerAuth: [] }],
    }
  }, TransactionController.upload);

  typedApp.get('/summary', {
    schema: {
      tags: ['Transactions'],
      summary: 'Resumo para listagem de transações',
      description: 'Retorna totais consolidados e categorias de acordo com os filtros informados.',
      security: [{ bearerAuth: [] }],
      querystring: listTransactionsSchema
    }
  }, TransactionController.summary);

  typedApp.get('/stats', {
    schema: {
      tags: ['Transactions'],
      summary: 'Estatísticas do dashboard',
      description: 'Retorna totais de receitas, despesas e burn rate do mês.',
      security: [{ bearerAuth: [] }],
    }
  }, TransactionController.stats);

  typedApp.get('/analytics', {
    schema: {
      tags: ['Transactions'],
      summary: 'Transações para análise',
      description: 'Retorna todas as transações do usuário para uso em gráficos e análises da página Analysis.',
      security: [{ bearerAuth: [] }],
    }
  }, TransactionController.getAnalytics);

  typedApp.post('/', {
    schema: {
      tags: ['Transactions'],
      summary: 'Criar transação',
      security: [{ bearerAuth: [] }],
      body: transactionSchema
    }
  }, TransactionController.create);

  typedApp.post('/bulk', {
    schema: {
      tags: ['Transactions'],
      summary: 'Criar transações em lote',
      security: [{ bearerAuth: [] }],
      body: bulkTransactionSchema
    }
  }, TransactionController.bulk);

  typedApp.put('/:id', {
    schema: {
      tags: ['Transactions'],
      summary: 'Atualizar transação',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: updateTransactionSchema
    }
  }, TransactionController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Transactions'],
      summary: 'Excluir transação',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    }
  }, TransactionController.delete);
}
