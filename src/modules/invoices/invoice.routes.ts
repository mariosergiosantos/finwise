import { FastifyInstance } from 'fastify';
import { InvoiceController } from './invoice.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';

/**
 * Rotas de importação de faturas.
 *
 * Endpoint PROTEGIDO (com JWT) — realiza o parse + IA com otimizações de histórico,
 * sem persistência automática no BD (o frontend salva após revisão).
 */
export async function invoiceRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJWT);
  app.post('/parse', InvoiceController.parse);
}

