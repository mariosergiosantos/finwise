import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { resolveDataScope } from '../../lib/data-scope';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import {
  accountsBodySchema,
  aggregateTransactionsBodySchema,
  budgetsBodySchema,
  categoriesBodySchema,
  creditCardsBodySchema,
  financingsBodySchema,
  goalsBodySchema,
  investmentsBodySchema,
  overviewBodySchema,
  recurringBodySchema,
  scopeBodySchema,
  searchTransactionsBodySchema,
} from './ai-tools.schema';
import { portfolioAiToolsService } from './ai-tools.portfolio.service';
import { aiToolsService } from './ai-tools.service';

// Unico chamador: o orquestrador do chat com os dados, no ai-service.
const AI_TOOLS_CALLERS = ['ai-service'];

/**
 * Ferramentas de consulta (somente leitura) do chat com os dados. O ai-service envia o
 * `userId` do JWT do usuario e o `scope` pedido pelo front; aqui `resolveDataScope` o valida
 * contra o grupo familiar real (403 se o membro nao for do grupo).
 */
export async function aiToolsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const preHandler = [verifyServiceToken, requireInternalIssuer(AI_TOOLS_CALLERS)];

  // Valida o escopo sem consultar dados: o chat o chama ANTES de qualquer custo de IA (403 se o membro nao e do grupo).
  typedApp.post('/scope', { schema: { body: scopeBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send({ mode: scope.mode });
  });

  typedApp.post('/overview', { schema: { body: overviewBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.overview(scope, request.body));
  });

  typedApp.post('/transactions/search', { schema: { body: searchTransactionsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.searchTransactions(scope, request.body));
  });

  typedApp.post('/transactions/aggregate', { schema: { body: aggregateTransactionsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.aggregateTransactions(scope, request.body));
  });

  typedApp.post('/categories', { schema: { body: categoriesBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.categories(scope, request.body));
  });

  typedApp.post('/budgets', { schema: { body: budgetsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.budgets(scope, request.body));
  });

  typedApp.post('/goals', { schema: { body: goalsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.goals(scope, request.body));
  });

  typedApp.post('/accounts', { schema: { body: accountsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.accounts(scope));
  });

  typedApp.post('/credit-cards', { schema: { body: creditCardsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.creditCards(scope, request.body));
  });

  typedApp.post('/recurring', { schema: { body: recurringBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await aiToolsService.recurring(scope));
  });

  typedApp.post('/investments', { schema: { body: investmentsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await portfolioAiToolsService.investments(scope, request.body));
  });

  typedApp.post('/financings', { schema: { body: financingsBodySchema }, preHandler }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await portfolioAiToolsService.financings(scope, request.body));
  });
}
