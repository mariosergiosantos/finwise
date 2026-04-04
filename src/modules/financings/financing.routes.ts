import { FastifyInstance } from 'fastify';
import { FinancingController } from './financing.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';

export async function financingRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJWT);

  app.get('/', FinancingController.list);
  app.get('/summary', FinancingController.summary);
  app.get('/:id', FinancingController.getById);
  app.post('/', FinancingController.create);
  app.put('/:id', FinancingController.update);
  app.delete('/:id', FinancingController.delete);
  app.post('/:id/pay-installment', FinancingController.payInstallment);
}
