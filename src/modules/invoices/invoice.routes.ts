import { FastifyInstance } from 'fastify';
import { InvoiceController } from './invoice.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';

/**
 * Rotas de importação de faturas.
 *
 * Endpoint PROTEGIDO (com JWT) — realiza o parse + IA com otimizações de histórico,
 * sem persistência automática no BD (o frontend salva após revisão).
 */
export async function invoiceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  
  typedApp.addHook('onRequest', verifyJWT);
  typedApp.post('/parse', {
    schema: {
      tags: ['Invoices'],
      summary: 'Parsear fatura (PDF/CSV)',
      description: 'Realiza parse de extrato sem persistência; retorna preview das transações.',
      security: [{ bearerAuth: [] }],
    }
  }, InvoiceController.parse);
}

