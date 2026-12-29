import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { TransactionController } from './transaction.controller';
import { batchTransactionsSchema, bulkTransactionSchema, importDuplicatesSchema, listTransactionsSchema, statsQuerySchema, transactionSchema, transferSchema, updateTransactionSchema } from './transaction.schema';

export async function transactionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Transactions'],
      summary: 'Listar transacoes',
      description: 'Retorna transacoes do usuario com filtros e paginacao. O mes segue o parametro view (padrao: o da fatura do cartao '
        + '(billingMonth) ou, sem ela, o da compra). Cada linha traz billingMonth e invoiceDueDate (vencimento da fatura, ou null).',
      security: [{ bearerAuth: [] }],
      querystring: listTransactionsSchema,
    },
  }, TransactionController.list);

  typedApp.get('/export', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      tags: ['Transactions'],
      summary: 'Exportar transacoes em CSV',
      description: 'Baixa as transacoes em CSV para Excel (UTF-8 com BOM, separador ;, decimal com virgula), com os mesmos '
        + 'filtros da listagem (view incluido) e sem paginacao (ate 50.000 linhas), com a coluna Mês da fatura. Disponivel em todos os planos. Rate limit: 10 req/min.',
      security: [{ bearerAuth: [] }],
      querystring: listTransactionsSchema,
    },
  }, TransactionController.exportCsv);

  typedApp.post('/upload', {
    preHandler: [checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)],
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 hour',
      },
    },
    schema: {
      tags: ['Transactions'],
      summary: 'Upload de extrato/fatura',
      description: '**Requer plano Pro ou Familia.** Envia PDF/CSV para extracao e categorizacao via IA. Rate limit: 10 req/hora.',
      security: [{ bearerAuth: [] }],
    },
  }, TransactionController.upload);

  typedApp.get('/summary', {
    schema: {
      tags: ['Transactions'],
      summary: 'Resumo para listagem de transacoes',
      description: 'Retorna totais consolidados e categorias de acordo com os filtros informados, com o mes contado como na listagem (view).',
      security: [{ bearerAuth: [] }],
      querystring: listTransactionsSchema,
    },
  }, TransactionController.summary);

  typedApp.get('/stats', {
    schema: {
      tags: ['Transactions'],
      summary: 'Estatisticas do dashboard',
      description: 'Retorna totais de receitas, despesas e burn rate do mes de competencia (o da fatura do cartao ou, sem ela, o da compra; '
        + 'padrao: o atual; aceita month e year).',
      security: [{ bearerAuth: [] }],
      querystring: statsQuerySchema,
    },
  }, TransactionController.stats);

  typedApp.get('/analytics', {
    schema: {
      tags: ['Transactions'],
      summary: 'Transacoes para analise',
      description: 'Retorna todas as transacoes do usuario para uso em graficos e analises da pagina Analysis.',
      security: [{ bearerAuth: [] }],
      querystring: scopeQuerySchema,
    },
  }, TransactionController.getAnalytics);

  typedApp.post('/', {
    schema: {
      tags: ['Transactions'],
      summary: 'Criar transacao',
      security: [{ bearerAuth: [] }],
      body: transactionSchema,
    },
  }, TransactionController.create);

  typedApp.post('/duplicates', {
    schema: {
      tags: ['Transactions'],
      summary: 'Quais linhas de um arquivo ja existem',
      description: 'Compara cada linha com as transacoes da conta (dia, valor, tipo e descricao normalizada) e devolve um booleano por linha.',
      security: [{ bearerAuth: [] }],
      body: importDuplicatesSchema,
    },
  }, TransactionController.importDuplicates);

  typedApp.post('/bulk', {
    schema: {
      tags: ['Transactions'],
      summary: 'Criar transacoes em lote',
      security: [{ bearerAuth: [] }],
      body: bulkTransactionSchema,
    },
  }, TransactionController.bulk);

  typedApp.post('/batch', {
    schema: {
      tags: ['Transactions'],
      summary: 'Excluir ou recategorizar varias transacoes de uma vez',
      description: 'Ate 100 ids. Cada item segue a regra da acao individual; o que nao puder ser feito (lancamento do banco, ponta de transferencia, movimento de investimento) vem em `skipped` com o motivo e o resto segue.',
      security: [{ bearerAuth: [] }],
      body: batchTransactionsSchema,
    },
  }, TransactionController.batch);

  typedApp.post('/transfers', {
    schema: {
      tags: ['Transactions'],
      summary: 'Transferir entre contas',
      description: 'Move dinheiro entre duas contas proprias: cria a saida e a entrada, fora dos totais. Excluir uma ponta exclui a outra.',
      security: [{ bearerAuth: [] }],
      body: transferSchema,
    },
  }, TransactionController.transfer);

  typedApp.put('/:id', {
    schema: {
      tags: ['Transactions'],
      summary: 'Atualizar transacao',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: updateTransactionSchema,
    },
  }, TransactionController.update);

  typedApp.post('/:id/apply-category-to-similar', {
    preHandler: [checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)],
    schema: {
      tags: ['Transactions'],
      summary: 'Aplicar a categoria as transacoes semelhantes',
      description: '**Requer plano Pro ou Familia.** Aplica a categoria desta transacao as outras do mesmo estabelecimento e tipo, exceto as que o proprio usuario ja definiu.',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, TransactionController.applyCategoryToSimilar);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Transactions'],
      summary: 'Excluir transacao',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, TransactionController.delete);
}
