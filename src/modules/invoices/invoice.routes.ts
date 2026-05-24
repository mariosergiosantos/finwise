import { FastifyInstance } from 'fastify';
import { InvoiceController } from './invoice.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { checkFeature } from '../../middlewares/check-feature';
import { FEATURE_KEYS } from '../../lib/feature-keys';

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
    preHandler: [checkFeature(FEATURE_KEYS.INVOICE_PARSING)],
    schema: {
      tags: ['Invoices'],
      summary: 'Parsear fatura (PDF/CSV)',
      description: '**Requer plano Pro ou Família.** Realiza parse de extrato sem persistência; retorna preview das transações.',
      security: [{ bearerAuth: [] }],
    }
  }, InvoiceController.parse);
}

