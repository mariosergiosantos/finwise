import { z } from 'zod';

export const createImportedFileBodySchema = z.object({
  fileName: z.string(),
  fileType: z.string().optional(),
  bank: z.string().optional(),
  totalAmount: z.number().optional(),
  transactionsCount: z.number().optional(),
  referenceMonth: z.number().optional(),
  referenceYear: z.number().optional(),
});

export type CreateImportedFileBody = z.infer<typeof createImportedFileBodySchema>;
