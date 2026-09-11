import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrivacyController } from './privacy.controller';
import { updateConsentsSchema, downloadParamsSchema } from './privacy.schema';

export async function privacyRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/me/consents', {
    schema: {
      tags: ['Privacy'],
      summary: 'Obter consentimentos LGPD',
      description: 'Retorna o estado atual dos consentimentos do usuário autenticado. Valores padrão são todos false.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.getConsents);

  typedApp.post('/me/consents', {
    config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Atualizar consentimentos LGPD',
      description: 'Atualiza consentimentos (PATCH-like: apenas as chaves enviadas são alteradas). Registra log de auditoria conforme art. 8º, §1º da LGPD.',
      body: updateConsentsSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.updateConsents);

  typedApp.post('/me/export', {
    config: { rateLimit: { max: 3, timeWindow: '1 day' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Solicitar exportação de dados (LGPD art. 18, V)',
      description: 'Inicia exportação assíncrona de todos os dados do usuário. Limite de uma solicitação a cada 24 horas.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.requestExport);

  typedApp.get('/me/export/requests', {
    schema: {
      tags: ['Privacy'],
      summary: 'Listar solicitações de exportação',
      description: 'Retorna todas as solicitações de exportação do usuário autenticado.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.listExportRequests);

  typedApp.get('/me/export/download/:id', {
    schema: {
      tags: ['Privacy'],
      summary: 'Download do arquivo exportado',
      description: 'Faz download do arquivo de exportação. Disponível por 7 dias após a conclusão.',
      params: downloadParamsSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.downloadExport);

  typedApp.delete('/me', {
    config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
    schema: {
      tags: ['Privacy'],
      summary: 'Excluir conta (LGPD art. 18, VI)',
      description: 'Soft-delete imediato: marca a conta como excluída e revoga todos os refresh tokens. Purge definitivo agendado para 30 dias.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, PrivacyController.deleteMe);
}
