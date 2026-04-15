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
      querystring: listTransactionsSchema
    }
  }, TransactionController.list);

  typedApp.post('/upload', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 hour'
      }
    }
  }, TransactionController.upload);
  typedApp.get('/dashboard/stats', TransactionController.stats);
}
