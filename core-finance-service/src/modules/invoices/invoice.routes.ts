import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InvoiceController } from './invoice.controller';

export async function invoiceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  typedApp.post('/parse', {
    schema: {
      tags: ['Invoices'],
      summary: 'Parsear fatura (PDF/CSV)',
      description: 'Realiza parse de extrato sem persistencia; retorna preview das transacoes. CSV vale para todos os planos (sem IA no Gratuito); **PDF requer plano Pro ou Familia** (recurso invoice_parsing).',
      security: [{ bearerAuth: [] }],
    },
  }, InvoiceController.parse);
}
