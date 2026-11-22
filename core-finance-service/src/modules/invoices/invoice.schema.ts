import { z } from 'zod';

/** Campo de formulario vazio ("") vale como nao informado. */
const optionalField = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema.optional());

/**
 * Campos de texto do multipart de `POST /invoices/parse` (enviados antes do arquivo). Todos opcionais: sem conta, o
 * parser segue a convencao de fatura (positivo = despesa).
 */
export const invoiceParseFieldsSchema = z.object({
  accountId: optionalField(z.string().uuid('Conta inválida.')),
});

export type InvoiceParseFields = z.infer<typeof invoiceParseFieldsSchema>;
