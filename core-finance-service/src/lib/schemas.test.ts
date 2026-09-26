import { paginationSchema } from './schemas';

describe('paginationSchema', () => {
  it('aplica defaults quando nao informado', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('aceita valores validos dentro dos limites', () => {
    expect(paginationSchema.parse({ page: 3, limit: 50 })).toEqual({ page: 3, limit: 50 });
    expect(paginationSchema.parse({ page: '3', limit: '100' })).toEqual({ page: 3, limit: 100 });
  });

  it('rejeita limit acima do teto (999999999)', () => {
    expect(() => paginationSchema.parse({ limit: 999999999 })).toThrow();
  });

  it('rejeita limit negativo', () => {
    expect(() => paginationSchema.parse({ limit: -1 })).toThrow();
  });

  it('rejeita page 0', () => {
    expect(() => paginationSchema.parse({ page: 0 })).toThrow();
  });

  it('rejeita page negativo', () => {
    expect(() => paginationSchema.parse({ page: -1 })).toThrow();
  });

  it('rejeita page/limit nao inteiros', () => {
    expect(() => paginationSchema.parse({ page: 1.5 })).toThrow();
    expect(() => paginationSchema.parse({ limit: 10.5 })).toThrow();
  });
});
