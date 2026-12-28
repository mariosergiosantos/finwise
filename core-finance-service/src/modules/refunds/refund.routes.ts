import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { RefundController } from './refund.controller';
import { refundCandidatesQuerySchema, refundLinkSchema, refundParamsSchema } from './refund.schema';

/** Sob `/transactions`: estorno de compra e devolucao de Pix. Sempre so dados do proprio usuario. */
export async function refundRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/:id/refund-candidates', {
    schema: {
      tags: ['Transactions'],
      summary: 'Lancamentos que este estorno pode estar desfazendo',
      description: 'Sentido oposto, ate 12 meses antes, com valor ainda nao abatido. Mesmo valor vem primeiro.',
      security: [{ bearerAuth: [] }],
      params: refundParamsSchema,
      querystring: refundCandidatesQuerySchema,
    },
  }, RefundController.candidates);

  typedApp.post('/:id/refund-links', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Transactions'],
      summary: 'Vincular um estorno ou devolucao ao lancamento original',
      description: 'O valor abate os originais do mais antigo para o mais novo; o que sobrar continua contando.',
      security: [{ bearerAuth: [] }],
      params: refundParamsSchema,
      body: refundLinkSchema,
    },
  }, RefundController.link);

  typedApp.delete('/:id/refund-links', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Transactions'],
      summary: 'Desfazer os vinculos de estorno de um lancamento',
      description: 'Vale para qualquer um dos lados. O estorno nao volta a ser vinculado automaticamente.',
      security: [{ bearerAuth: [] }],
      params: refundParamsSchema,
      body: z.any().optional(),
    },
  }, RefundController.unlink);
}
