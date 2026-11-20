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

  it('recusa valor que nao seja true ou false', () => {
    expect(() => listAccountsQuerySchema.parse({ includeArchived: 'talvez' })).toThrow();
  });
});
