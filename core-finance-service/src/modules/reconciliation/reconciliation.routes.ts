import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ReconciliationController } from './reconciliation.controller';

export async function reconciliationRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.post('/preview', {
    preHandler: [checkFeature(FEATURE_KEYS.INVOICE_PARSING)],
    schema: {
      tags: ['Reconciliation'],
      summary: 'Comparar a fatura do cartão (xlsx/csv) com as transações do app',
      description:
        'Multipart: `file` (xlsx ou csv), `accountId`, `month`, `year` (mês de vencimento da fatura) e `statementTotal` opcional. ' +
        'Somente leitura: devolve o que confere, o que falta no app e o que sobra. Não grava nem guarda o arquivo.',
      security: [{ bearerAuth: [] }],
    },
  }, ReconciliationController.preview);

  typedApp.post('/apply', {
    preHandler: [checkFeature(FEATURE_KEYS.INVOICE_PARSING)],
    schema: {
      tags: ['Reconciliation'],
      summary: 'Aplicar as correções confirmadas da conciliação da fatura',
      description:
        'Multipart: os mesmos campos do preview mais `addLines` (JSON com os números das linhas do arquivo a inserir) e ' +
        '`excludeIds` (JSON com os ids das transações a excluir dos totais). O servidor refaz a análise com o arquivo e só ' +
        'aceita o que realmente falta ou sobra. Idempotente.',
      security: [{ bearerAuth: [] }],
    },
  }, ReconciliationController.apply);
}
