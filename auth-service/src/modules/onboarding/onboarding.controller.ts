import type { FastifyReply, FastifyRequest } from 'fastify';
import type { completeStepParamsSchema } from './onboarding.schema';
import { onboardingService } from './onboarding.service';

export class OnboardingController {
  static async completeStep(
    request: FastifyRequest<{ Params: typeof completeStepParamsSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const state = await onboardingService.completeStep(userId, request.params.step);

    if (!state) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    return reply.send(state);
  }

  static async dismiss(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const state = await onboardingService.dismiss(userId);

    if (!state) {
      return reply.status(404).send({ message: 'Usuário não encontrado.' });
    }

    return reply.send(state);
  }
}
