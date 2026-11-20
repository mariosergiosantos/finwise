import { listAccountsQuerySchema } from './account.schema';

describe('listAccountsQuerySchema.includeArchived', () => {
  it('assume false quando o parametro nao vem', () => {
    expect(listAccountsQuerySchema.parse({}).includeArchived).toBe(false);
  });

  // Regressao: z.coerce.boolean() faz Boolean("false") === true, entao o front, que sempre
  // envia includeArchived=false, recebia as contas arquivadas na listagem padrao.
  it('le a string "false" como false', () => {
    expect(listAccountsQuerySchema.parse({ includeArchived: 'false' }).includeArchived).toBe(false);
  });

  it('le a string "true" como true', () => {
    expect(listAccountsQuerySchema.parse({ includeArchived: 'true' }).includeArchived).toBe(true);
  });

  // A rota valida a query e entrega o valor ja convertido; o controller chama parse de novo.
  it('e idempotente: aceita o booleano que ele mesmo devolveu', () => {
    const once = listAccountsQuerySchema.parse({ includeArchived: 'true' });
    expect(listAccountsQuerySchema.parse(once).includeArchived).toBe(true);
    expect(listAccountsQuerySchema.parse(listAccountsQuerySchema.parse({})).includeArchived).toBe(false);
  });

  it('recusa valor que nao seja true ou false', () => {
    expect(() => listAccountsQuerySchema.parse({ includeArchived: 'talvez' })).toThrow();
  });
});
