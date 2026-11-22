import { FastifyInstance, FastifyRequest } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InvoiceController } from './invoice.controller';

const perUser = (request: FastifyRequest): string => (request.user as { sub?: string } | undefined)?.sub ?? request.ip;

export async function invoiceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  typedApp.post('/parse', {
    // IMP-07: cada arquivo categoriza todas as linhas pela IA. Limite por USUARIO (nao por IP: atras do
    // gateway muita gente divide o IP); o hook do rate limit roda depois do verifyJWT, entao `request.user` existe.
    config: { rateLimit: { max: 10, timeWindow: '1 hour', keyGenerator: perUser } },
    schema: {
      tags: ['Invoices'],
      summary: 'Parsear fatura (PDF/CSV)',
      description: 'Realiza parse de extrato sem persistencia; retorna preview das transacoes. CSV vale para todos os planos (sem IA no Gratuito); **PDF requer plano Pro ou Familia** (recurso invoice_parsing). Rate limit: 10 arquivos/hora por usuario; ate 1000 linhas por arquivo (413 acima disso).',
      security: [{ bearerAuth: [] }],
    },
  }, InvoiceController.parse);
}
