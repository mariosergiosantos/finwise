import { FastifyInstance } from 'fastify';
import { TransactionController } from './transaction.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { listTransactionsSchema } from './transaction.schema';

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
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 hour'
      }
    },
    schema: {
      tags: ['Transactions'],
      summary: 'Upload de extrato/fatura',
      description: 'Envia PDF/CSV para extração e categorização via IA. Rate limit: 10 req/hora.',
      security: [{ bearerAuth: [] }],
    }
  }, TransactionController.upload);

  typedApp.get('/dashboard/stats', {
    schema: {
      tags: ['Transactions'],
      summary: 'Estatísticas do dashboard',
      description: 'Retorna totais de receitas, despesas e burn rate do mês.',
      security: [{ bearerAuth: [] }],
    }
  }, TransactionController.stats);
}
