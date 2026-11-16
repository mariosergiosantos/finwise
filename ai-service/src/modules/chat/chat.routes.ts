import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import {
  deleteAllConversationsHandler,
  deleteConversationHandler,
  listConversationsHandler,
  listMessagesHandler,
  postMessageHandler,
} from './chat.controller';
import { conversationParamsSchema, postMessageBodySchema } from './chat.schema';

// Limite por USUARIO (nao por IP: atras do gateway muita gente compartilha o mesmo IP). O hook de
// rate limit da rota roda depois do `verifyJWT` do plugin, entao `request.user` ja esta preenchido.
const perUser = (request: FastifyRequest): string => (request.user as { sub?: string } | undefined)?.sub ?? request.ip;

/**
 * Chat com os dados ("Conversar com meus dados"). Rotas publicas autenticadas pelo JWT do
 * usuario, registradas em /ai-chat no app.ts.
 */
export async function chatRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.post('/messages', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: perUser } },
    schema: {
      tags: ['AI Chat'],
      summary: 'Enviar uma pergunta ao assistente',
      description:
        'A IA consulta os dados do usuário por ferramentas de leitura e responde. Exige o plano com `ai_chat` e o consentimento de IA. Limite: 10 perguntas/minuto e a cota diária.',
      security: [{ bearerAuth: [] }],
      body: postMessageBodySchema,
    },
    handler: postMessageHandler,
  });

  typedApp.get('/conversations', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perUser } },
    schema: { tags: ['AI Chat'], summary: 'Listar as conversas do usuário', security: [{ bearerAuth: [] }] },
    handler: listConversationsHandler,
  });

  typedApp.get('/conversations/:id/messages', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: perUser } },
    schema: { tags: ['AI Chat'], summary: 'Mensagens de uma conversa', security: [{ bearerAuth: [] }], params: conversationParamsSchema },
    handler: listMessagesHandler,
  });

  typedApp.delete('/conversations/:id', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: perUser } },
    schema: { tags: ['AI Chat'], summary: 'Apagar uma conversa', security: [{ bearerAuth: [] }], params: conversationParamsSchema },
    handler: deleteConversationHandler,
  });

  typedApp.delete('/conversations', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: perUser } },
    schema: { tags: ['AI Chat'], summary: 'Apagar todo o histórico do chat', security: [{ bearerAuth: [] }] },
    handler: deleteAllConversationsHandler,
  });
}
