import { FastifyInstance } from 'fastify';
import { scopeQuerySchema } from '../../lib/data-scope';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { AccountController } from './account.controller';
import { adjustBalanceSchema, createAccountSchema, listAccountsQuerySchema, updateAccountSchema } from './account.schema';

export async function accountRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Accounts'],
      summary: 'Listar contas e cartoes',
      security: [{ bearerAuth: [] }],
      querystring: listAccountsQuerySchema,
    },
  }, AccountController.list);

  typedApp.get('/summary', {
    schema: {
      tags: ['Accounts'],
      summary: 'Saldo total e por conta',
      security: [{ bearerAuth: [] }],
      querystring: scopeQuerySchema,
    },
  }, AccountController.summary);

  typedApp.post('/', {
    schema: {
      tags: ['Accounts'],
      summary: 'Criar conta ou cartao',
      security: [{ bearerAuth: [] }],
      body: createAccountSchema,
    },
  }, AccountController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Accounts'],
      summary: 'Atualizar conta ou cartao',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: updateAccountSchema,
    },
  }, AccountController.update);

  typedApp.post('/:id/adjust-balance', {
    schema: {
      tags: ['Accounts'],
      summary: 'Ajustar o saldo de uma conta manual',
      description: 'Lanca a diferenca entre o saldo informado e o calculado como um ajuste fora dos totais (receita/despesa).',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: adjustBalanceSchema,
    },
  }, AccountController.adjustBalance);

  typedApp.post('/:id/archive', {
    schema: {
      tags: ['Accounts'],
      summary: 'Arquivar conta',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, AccountController.archive);

  typedApp.post('/:id/unarchive', {
    schema: {
      tags: ['Accounts'],
      summary: 'Reativar conta arquivada',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, AccountController.unarchive);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Accounts'],
      summary: 'Excluir conta (somente sem transacoes vinculadas)',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, AccountController.delete);
}
