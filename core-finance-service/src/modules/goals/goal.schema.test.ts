import { listGoalsQuerySchema } from './goal.schema';

describe('listGoalsQuerySchema.includeArchived', () => {
  it('assume false quando o parametro nao vem', () => {
    expect(listGoalsQuerySchema.parse({}).includeArchived).toBe(false);
  });

  // Regressao: z.coerce.boolean() faz Boolean("false") === true, entao o front, que sempre
  // envia includeArchived=false, recebia as metas arquivadas na listagem padrao.
  it('le a string "false" como false', () => {
    expect(listGoalsQuerySchema.parse({ includeArchived: 'false' }).includeArchived).toBe(false);
  });

  it('le a string "true" como true', () => {
    expect(listGoalsQuerySchema.parse({ includeArchived: 'true' }).includeArchived).toBe(true);
  });

  // A rota valida a query e entrega o valor ja convertido; o controller chama parse de novo.
  it('e idempotente: aceita o booleano que ele mesmo devolveu', () => {
    const once = listGoalsQuerySchema.parse({ includeArchived: 'true' });
    expect(listGoalsQuerySchema.parse(once).includeArchived).toBe(true);
    expect(listGoalsQuerySchema.parse(listGoalsQuerySchema.parse({})).includeArchived).toBe(false);
  });

  it('recusa valor que nao seja true ou false', () => {
    expect(() => listGoalsQuerySchema.parse({ includeArchived: 'talvez' })).toThrow();
  });
});
