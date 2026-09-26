import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { categorizeSyncHandler, categorizationStatsHandler, extractTransactionsHandler } from './categorization.controller';

// Unico chamador real hoje (grep de `signInternalToken('ai-service')` em
// core-finance-service/src/lib/ai-service.client.ts). /categorize/stats nao tem
// chamador HTTP conhecido (so testes) — restrito ao mesmo dono por ser o unico
// consumidor real deste servico; ver fase-2-report.md.
const AI_SERVICE_READERS = ['core-finance-service'];

export async function categorizationRoutes(app: FastifyInstance) {
  // TODO(validacao): `categorizeSyncRequestSchema` existe em categorization.schema.ts
  // mas nao esta ligado a esta rota — o corpo chega ao handler sem validacao em
  // runtime, apenas tipado. Ligar exige decidir o comportamento para payload
  // invalido (hoje seguiria adiante), por isso nao foi alterado junto do CI.
  app.post('/categorize', {
    preHandler: [verifyServiceToken, requireInternalIssuer(AI_SERVICE_READERS)],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Categoriza transações financeiras com IA (síncrono)',
      description: 'Endpoint service-to-service. Verifica consentimento e feature gate antes de processar.',
      security: [{ serviceToken: [] }],
    },
    handler: categorizeSyncHandler,
  });

  app.get('/categorize/stats', {
    preHandler: [verifyServiceToken, requireInternalIssuer(AI_SERVICE_READERS)],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Estatísticas do cache de categorização',
      security: [{ serviceToken: [] }],
    },
    handler: categorizationStatsHandler,
  });

  app.post('/extract', {
    preHandler: [verifyServiceToken, requireInternalIssuer(AI_SERVICE_READERS)],
    schema: {
      tags: ['Internal - Categorization'],
      summary: 'Extrai transações de texto livre com IA',
      security: [{ serviceToken: [] }],
    },
    handler: extractTransactionsHandler,
  });
}
