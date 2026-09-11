import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { OnboardingController } from './onboarding.controller';
import { completeStepParamsSchema } from './onboarding.schema';

export async function onboardingRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/steps/:step', {
    config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
    schema: {
      tags: ['Onboarding'],
      summary: 'Marcar passo do onboarding como concluido',
      description: 'Idempotente. Concluir o ultimo passo pendente encerra o onboarding.',
      params: completeStepParamsSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, OnboardingController.completeStep);

  typedApp.post('/dismiss', {
    config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
    schema: {
      tags: ['Onboarding'],
      summary: 'Dispensar o checklist de onboarding',
      description: 'Idempotente. Preserva a data da primeira dispensa.',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, OnboardingController.dismiss);
}
