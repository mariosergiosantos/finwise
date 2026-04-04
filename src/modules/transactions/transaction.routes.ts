import { FastifyInstance } from 'fastify';
import { TransactionController } from './transaction.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';

// Define a tipagem do usuário extraído do Token JWT para o Fastify
declare module "@fastify/jwt" {
  interface FastifyJWT {
    user: {
      sub: string;
    };
  }
}

export async function transactionRoutes(app: FastifyInstance) {
  // Configura interceptação via Owner-Only access
  app.addHook('onRequest', verifyJWT);

  app.get('/', TransactionController.list);
  app.post('/upload', TransactionController.upload);
  app.get('/dashboard/stats', TransactionController.stats);
}
