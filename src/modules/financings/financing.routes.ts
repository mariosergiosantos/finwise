import { FastifyInstance } from 'fastify';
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
      querystring: listFinancingsSchema
    }
  }, FinancingController.list);

  typedApp.get('/summary', FinancingController.summary);

  typedApp.get('/:id', {
    schema: {
      params: idParamSchema
    }
  }, FinancingController.getById);

  typedApp.post('/', {
    schema: {
      body: financingSchema
    }
  }, FinancingController.create);

  typedApp.put('/:id', {
    schema: {
      params: idParamSchema,
      body: updateFinancingSchema
    }
  }, FinancingController.update);

  typedApp.delete('/:id', {
    schema: {
      params: idParamSchema
    }
  }, FinancingController.delete);

  typedApp.post('/:id/pay-installment', {
    schema: {
      params: idParamSchema
    }
  }, FinancingController.payInstallment);
}
