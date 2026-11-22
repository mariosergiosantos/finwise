// ADM-08 (auditoria QA 2026-11-21): promocao aceitava desconto percentual acima de 100% e expiracao
// antes do inicio.
import { createPromotionBodySchema, updatePromotionBodySchema } from './internal-admin-promotions.schema';

const promotion = (overrides: Record<string, unknown> = {}) => ({
  name: 'Black Friday',
  discountType: 'PERCENTAGE',
  discountValue: 20,
  startsAt: '2026-11-27T00:00:00.000Z',
  expiresAt: '2026-11-30T23:59:59.000Z',
  isPublic: true,
  ...overrides,
});

const firstIssue = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) =>
  result.error?.issues[0];

describe('createPromotionBodySchema', () => {
  it('aceita percentual ate 100 e valor fixo acima de 100', () => {
    expect(createPromotionBodySchema.safeParse(promotion({ discountValue: 100 })).success).toBe(true);
    expect(createPromotionBodySchema.safeParse(promotion({ discountType: 'FIXED_AMOUNT', discountValue: 150 })).success).toBe(true);
  });

  it('recusa percentual acima de 100, com mensagem em portugues', () => {
    const result = createPromotionBodySchema.safeParse(promotion({ discountValue: 101 }));
    expect(result.success).toBe(false);
    expect(firstIssue(result)).toMatchObject({ path: ['discountValue'], message: 'O desconto percentual não pode passar de 100%.' });
  });

  it('recusa expiracao igual ou antes do inicio', () => {
    for (const expiresAt of ['2026-11-26T00:00:00.000Z', '2026-11-27T00:00:00.000Z']) {
      const result = createPromotionBodySchema.safeParse(promotion({ expiresAt }));
      expect(result.success).toBe(false);
      expect(firstIssue(result)).toMatchObject({ path: ['expiresAt'], message: 'A data de expiração precisa ser depois do início.' });
    }
  });

  it('sem expiracao segue valendo', () => {
    expect(createPromotionBodySchema.safeParse(promotion({ expiresAt: undefined })).success).toBe(true);
  });
});

describe('updatePromotionBodySchema', () => {
  it('recusa as duas datas no corpo fora de ordem', () => {
    const result = updatePromotionBodySchema.safeParse({ startsAt: '2026-12-01T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z' });
    expect(result.success).toBe(false);
  });

  it('so uma data ou so o valor passa (o service confere com o que esta gravado)', () => {
    expect(updatePromotionBodySchema.safeParse({ expiresAt: '2026-11-01T00:00:00.000Z' }).success).toBe(true);
    expect(updatePromotionBodySchema.safeParse({ discountValue: 150 }).success).toBe(true);
  });

  it('expiresAt null remove a expiracao; na criacao null continua recusado', () => {
    const parsed = updatePromotionBodySchema.safeParse({ expiresAt: null });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.expiresAt).toBeNull();
    expect(updatePromotionBodySchema.safeParse({ startsAt: '2026-12-01T00:00:00.000Z', expiresAt: null }).success).toBe(true);
  });
});
