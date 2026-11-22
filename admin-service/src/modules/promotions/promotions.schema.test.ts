// ADM-08 (auditoria QA 2026-11-21): promocao aceitava desconto percentual acima de 100% e expiracao
// antes do inicio. O billing-service confere de novo (e com o que esta gravado, no update).
import { createPromotionSchema, updatePromotionSchema } from './promotions.schema';

const promotion = (overrides: Record<string, unknown> = {}) => ({
  name: 'Black Friday',
  discountType: 'PERCENTAGE',
  discountValue: 20,
  startsAt: '2026-11-27T00:00:00.000Z',
  expiresAt: '2026-11-30T23:59:59.000Z',
  ...overrides,
});

describe('createPromotionSchema', () => {
  it('aceita percentual ate 100 e valor fixo acima de 100', () => {
    expect(createPromotionSchema.safeParse(promotion({ discountValue: 100 })).success).toBe(true);
    expect(createPromotionSchema.safeParse(promotion({ discountType: 'FIXED_AMOUNT', discountValue: 150 })).success).toBe(true);
    expect(createPromotionSchema.safeParse(promotion({ expiresAt: undefined })).success).toBe(true);
  });

  it('recusa percentual acima de 100, com mensagem em portugues', () => {
    const result = createPromotionSchema.safeParse(promotion({ discountValue: 101 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ['discountValue'], message: 'O desconto percentual não pode passar de 100%.' });
  });

  it('recusa expiracao igual ou antes do inicio', () => {
    for (const expiresAt of ['2026-11-26T00:00:00.000Z', '2026-11-27T00:00:00.000Z']) {
      const result = createPromotionSchema.safeParse(promotion({ expiresAt }));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]).toMatchObject({ path: ['expiresAt'], message: 'A data de expiração precisa ser depois do início.' });
    }
  });
});

describe('updatePromotionSchema', () => {
  it('recusa as duas datas no corpo fora de ordem', () => {
    expect(updatePromotionSchema.safeParse({ startsAt: '2026-12-01T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z' }).success).toBe(false);
  });

  it('so uma data ou so o valor passa (o billing confere com o que esta gravado)', () => {
    expect(updatePromotionSchema.safeParse({ expiresAt: '2026-11-01T00:00:00.000Z' }).success).toBe(true);
    expect(updatePromotionSchema.safeParse({ discountValue: 150 }).success).toBe(true);
  });

  it('expiresAt null passa no update (remove a expiracao)', () => {
    const parsed = updatePromotionSchema.safeParse({ expiresAt: null });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.expiresAt).toBeNull();
  });
});
