import { z } from 'zod';

export const institutionParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createInstitutionSchema = z.object({
  name: z.string().trim().min(1).max(100),
  sigla: z.string().trim().min(1).max(3),
  color: z.string().min(1).max(20),
});

export const updateInstitutionSchema = createInstitutionSchema.partial();
