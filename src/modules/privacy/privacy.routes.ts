import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrivacyController } from './privacy.controller';
import { downloadParamsSchema, updateConsentsSchema } from './privacy.schema';

export async function privacyRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/me/consents', {
    schema: {
      tags: ['Privacy'],
      summary: 'Obter consentimentos LGPD',
      description: 'Retorna o estado atual dos consentimentos do usuario autenticado.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.getConsents);

  typedApp.post('/me/consents', {
    config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Atualizar consentimentos LGPD',
      description: 'Atualiza consentimentos de forma parcial e registra trilha de auditoria.',
      body: updateConsentsSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.updateConsents);

  typedApp.post('/me/export', {
    config: { rateLimit: { max: 3, timeWindow: '1 day' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Solicitar exportacao de dados',
      description: 'Inicia exportacao assincrona dos dados sob ownership do auth-service e snapshot de billing.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.requestExport);

  typedApp.get('/me/export/requests', {
    schema: {
      tags: ['Privacy'],
      summary: 'Listar solicitacoes de exportacao',
      description: 'Retorna as solicitacoes de exportacao do usuario autenticado.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.listExportRequests);

  typedApp.get('/me/export/download/:id', {
    schema: {
      tags: ['Privacy'],
      summary: 'Download do arquivo exportado',
      description: 'Faz download do arquivo de exportacao. Disponivel por 7 dias apos a conclusao.',
      params: downloadParamsSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.downloadExport);

  typedApp.delete('/me', {
    config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Excluir conta',
      description: 'Soft-delete imediato: marca a conta como excluida e revoga todos os refresh tokens.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.deleteMe);
}
