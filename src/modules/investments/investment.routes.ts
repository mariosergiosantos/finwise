import { FastifyInstance } from 'fastify';
import { InvestmentController } from './investment.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';

export async function investmentRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJWT);

  app.get('/', InvestmentController.list);
  app.get('/summary', InvestmentController.summary);
  app.get('/:id', InvestmentController.getById);
  app.post('/', InvestmentController.create);
  app.put('/:id', InvestmentController.update);
  app.delete('/:id', InvestmentController.delete);
}
