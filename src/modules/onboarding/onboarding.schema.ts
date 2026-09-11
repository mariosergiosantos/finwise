import { z } from 'zod';
import { ONBOARDING_STEPS } from './onboarding.service';

export const completeStepParamsSchema = z.object({
  step: z.enum(ONBOARDING_STEPS).describe('Passo do checklist de primeiros passos'),
});
