import { FastifyInstance } from 'fastify';
import { InvoiceController } from './invoice.controller';

/**
 * Rotas de importação de faturas.
 *
 * Endpoint PÚBLICO (sem JWT) — apenas parse + IA, sem persistência no BD do backend.
 * O frontend salva as transações no Supabase após revisão do usuário.
 */
export async function invoiceRoutes(app: FastifyInstance) {
  app.post('/parse', InvoiceController.parse);
}

