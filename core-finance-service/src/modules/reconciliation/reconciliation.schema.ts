import { z } from 'zod';
import { parseAmountToCents } from './statement-reader';

/** Campos do multipart de `POST /transactions/reconciliation/preview` (o arquivo vem na parte "file"). */
export const previewFieldsSchema = z.object({
  accountId: z.string().uuid(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  statementTotal: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value.trim() === '') return null;
      const cents = parseAmountToCents(value);
      if (cents === null || cents < 0) {
        ctx.addIssue({ code: 'custom', message: 'Total da fatura inválido.' });
        return z.NEVER;
      }
      return cents;
    }),
});

export type PreviewFields = z.infer<typeof previewFieldsSchema>;

const MAX_SELECTION = 5000;

/** Campo multipart com um array JSON (ex.: "[16,17]"); ausente ou vazio vale lista vazia. */
function jsonArray<T extends z.ZodTypeAny>(item: T) {
  return z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value.trim() === '') return [] as z.infer<T>[];
      try {
        const parsed = z.array(item).max(MAX_SELECTION).safeParse(JSON.parse(value));
        if (parsed.success) return parsed.data;
      } catch {
        // cai no erro abaixo
      }
      ctx.addIssue({ code: 'custom', message: 'Seleção inválida.' });
      return z.NEVER;
    });
}

/** Campos do multipart de `POST /transactions/reconciliation/apply`: os do preview mais a seleção do usuário. */
export const applyFieldsSchema = previewFieldsSchema.extend({
  addLines: jsonArray(z.number().int().min(1)),
  excludeIds: jsonArray(z.string().uuid()),
});

export type ApplyFields = z.infer<typeof applyFieldsSchema>;
