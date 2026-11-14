import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { subjectDataService } from './subject-data.service';

// So o auth-service orquestra exportacao e eliminacao de conta.
const SUBJECT_DATA_CALLERS = ['auth-service'];

// Os destinatarios vao no corpo (POST): e-mail e telefone nao devem ficar em URL nem em log de acesso.
const bodySchema = z.object({
  recipients: z.array(z.string().min(3).max(320)).min(1).max(5),
});

export async function subjectDataRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/subject-data/export', {
    preHandler: [verifyServiceToken, requireInternalIssuer(SUBJECT_DATA_CALLERS)],
    schema: { tags: ['InternalSubjectData'], body: bodySchema },
  }, async (request, reply) => {
    const data = await subjectDataService.export(request.body.recipients);
    return reply.send({ service: 'notification-service', data });
  });

  typedApp.post('/subject-data/purge', {
    preHandler: [verifyServiceToken, requireInternalIssuer(SUBJECT_DATA_CALLERS)],
    schema: { tags: ['InternalSubjectData'], body: bodySchema },
  }, async (request, reply) => {
    const deleted = await subjectDataService.purge(request.body.recipients);
    return reply.send({ service: 'notification-service', deleted });
  });
}
