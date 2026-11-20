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

  it('recusa valor que nao seja true ou false', () => {
    expect(() => listGoalsQuerySchema.parse({ includeArchived: 'talvez' })).toThrow();
  });
});
