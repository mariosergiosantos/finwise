import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InvoiceController } from './invoice.controller';

export async function invoiceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  typedApp.post('/parse', {
    preHandler: [checkFeature(FEATURE_KEYS.INVOICE_PARSING)],
    schema: {
      tags: ['Invoices'],
      summary: 'Parsear fatura (PDF/CSV)',
      description: '**Requer plano Pro ou Familia.** Realiza parse de extrato sem persistencia; retorna preview das transacoes.',
      security: [{ bearerAuth: [] }],
    },
  }, InvoiceController.parse);
}
