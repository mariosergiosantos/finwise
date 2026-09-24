import { isUniqueConstraintError } from './prisma-errors';

describe('isUniqueConstraintError', () => {
  it('reconhece só o código P2002 do Prisma', () => {
    expect(isUniqueConstraintError({ code: 'P2002' })).toBe(true);
    expect(isUniqueConstraintError({ code: 'P2025' })).toBe(false);
    expect(isUniqueConstraintError(new Error('db down'))).toBe(false);
    expect(isUniqueConstraintError(null)).toBe(false);
  });
});
