import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { OpenFinanceController } from './open-finance.controller';
import {
  confirmConnectionSchema,
  connectTokenSchema,
  idParamsSchema,
  removeConnectionQuerySchema,
  userParamsSchema,
} from './open-finance.schema';

const TAGS = ['Open Finance'];
const SECURITY = [{ bearerAuth: [] }];
const ACCOUNT_DELETION_CALLERS = ['auth-service'];

export async function openFinanceRoutes(app: FastifyInstance) {
  // Rota publica: autenticada pelo segredo no header, verificado no service.
  app.post('/webhooks/pluggy', {
    config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
    schema: { tags: TAGS, summary: 'Recebe notificacoes da Pluggy' },
  }, OpenFinanceController.webhook);

  await app.register(protectedRoutes);
}

async function protectedRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.post('/connect-token', {
    // Cada token gera chamada paga na Pluggy e a abertura do widget e acao humana.
    config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    schema: {
      tags: TAGS,
      summary: 'Gera o token para abrir o widget de conexao',
      security: SECURITY,
      body: connectTokenSchema,
    },
  }, OpenFinanceController.createConnectToken);

  typedApp.get('/connections', {
    schema: { tags: TAGS, summary: 'Listar conexoes bancarias', security: SECURITY },
  }, OpenFinanceController.list);

  typedApp.post('/connections', {
    config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    schema: {
      tags: TAGS,
      summary: 'Confirmar conexao criada no widget',
      security: SECURITY,
      body: confirmConnectionSchema,
    },
  }, OpenFinanceController.confirmConnection);

  typedApp.post('/connections/:id/sync', {
    // Acao humana com cooldown de 1h por conexao no service; aqui so o teto por pessoa.
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: TAGS,
      summary: 'Pedir atualizacao dos dados do banco agora',
      security: SECURITY,
      params: idParamsSchema,
      body: z.any().optional(),
    },
  }, OpenFinanceController.requestSync);

  typedApp.delete('/connections/:id', {
    schema: {
      tags: TAGS,
      summary: 'Desconectar banco e revogar o consentimento',
      security: SECURITY,
      params: idParamsSchema,
      querystring: removeConnectionQuerySchema,
      body: z.any().optional(),
    },
  }, OpenFinanceController.remove);

  typedApp.get('/accounts/:id/bills', {
    schema: { tags: TAGS, summary: 'Faturas do cartao conectado', security: SECURITY, params: idParamsSchema },
  }, OpenFinanceController.listBills);

  typedApp.get('/commitments', {
    schema: { tags: TAGS, summary: 'Parcelas comprometidas nos proximos meses', security: SECURITY },
  }, OpenFinanceController.commitments);
}

export async function internalOpenFinanceRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.delete('/users/:userId', {
    schema: { params: userParamsSchema, body: z.any().optional() },
    preHandler: [verifyServiceToken, requireInternalIssuer(ACCOUNT_DELETION_CALLERS)],
  }, OpenFinanceController.revokeForUser);
}
