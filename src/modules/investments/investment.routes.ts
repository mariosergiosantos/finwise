import { FastifyInstance } from 'fastify';
import { InvestmentController } from './investment.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { 
  listInvestmentsSchema, 
  investmentSchema, 
  updateInvestmentSchema 
} from './investment.schema';
import { idParamSchema } from '../../lib/schemas';

export async function investmentRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      querystring: listInvestmentsSchema
    }
  }, InvestmentController.list);

  typedApp.get('/summary', InvestmentController.summary);

  typedApp.get('/:id', {
    schema: {
      params: idParamSchema
    }
  }, InvestmentController.getById);

  typedApp.post('/', {
    schema: {
      body: investmentSchema
    }
  }, InvestmentController.create);

  typedApp.put('/:id', {
    schema: {
      params: idParamSchema,
      body: updateInvestmentSchema
    }
  }, InvestmentController.update);

  typedApp.delete('/:id', {
    schema: {
      params: idParamSchema
    }
  }, InvestmentController.delete);
}
