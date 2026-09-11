import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { categorizeSyncRequestSchema } from './categorization.schema';
import { categorizeSyncHandler, categorizationStatsHandler, extractTransactionsHandler } from './categorization.controller';

export async function categorizationRoutes(app: FastifyInstance) {
  app.post('/categorize', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Categoriza transações financeiras com IA (síncrono)',
      description: 'Endpoint service-to-service. Verifica consentimento e feature gate antes de processar.',
      security: [{ serviceToken: [] }],
    },
    handler: categorizeSyncHandler,
  });

  app.get('/categorize/stats', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Estatísticas do cache de categorização',
      security: [{ serviceToken: [] }],
    },
    handler: categorizationStatsHandler,
  });

  app.post('/extract', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Extrai transações de texto livre com IA',
      security: [{ serviceToken: [] }],
    },
    handler: extractTransactionsHandler,
  });
}
