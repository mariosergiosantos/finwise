import { createGoalSchema, listGoalsQuerySchema, updateGoalSchema } from './goal.schema';

// PLAN-05: a meta aceitava data alvo antes da data de inicio.
describe('datas da meta', () => {
  const goal = { name: 'Viagem', targetAmount: 1000 };

  it('create recusa data alvo antes do inicio, com mensagem em portugues', () => {
    const result = createGoalSchema.safeParse({ ...goal, startDate: '2026-06-01', targetDate: '2026-05-31' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['targetDate'],
      message: 'A data alvo não pode ser anterior à data de início.',
    });
  });

  it('create aceita data alvo no mesmo dia ou depois do inicio, e sem uma das datas', () => {
    expect(createGoalSchema.safeParse({ ...goal, startDate: '2026-06-01', targetDate: '2026-06-01' }).success).toBe(true);
    expect(createGoalSchema.safeParse({ ...goal, startDate: '2026-06-01', targetDate: null }).success).toBe(true);
    expect(createGoalSchema.safeParse({ ...goal, targetDate: '2020-01-01' }).success).toBe(true);
  });

  it('update recusa quando as duas datas vem no corpo e nao batem', () => {
    expect(updateGoalSchema.safeParse({ startDate: '2026-06-01', targetDate: '2026-05-31' }).success).toBe(false);
    expect(updateGoalSchema.safeParse({ targetDate: '2026-05-31' }).success).toBe(true);
  });
});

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
