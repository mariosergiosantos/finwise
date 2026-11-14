import { registerSchema, changePasswordSchema, loginSchema } from './auth.schema';

const baseRegisterPayload = {
  email: 'user@test.com',
  currency: 'BRL',
  termsAcceptedAt: '2026-01-01T00:00:00.000Z',
};

describe('registerSchema - politica de senha', () => {
  it('rejeita senha menor que 8 caracteres', () => {
    const result = registerSchema.safeParse({ ...baseRegisterPayload, password: '1234567' });
    expect(result.success).toBe(false);
  });

  it('rejeita senha sem numero', () => {
    const result = registerSchema.safeParse({ ...baseRegisterPayload, password: 'abcdefgh' });
    expect(result.success).toBe(false);
  });

  it('rejeita senha sem letra', () => {
    const result = registerSchema.safeParse({ ...baseRegisterPayload, password: '12345678' });
    expect(result.success).toBe(false);
  });

  it.each(['12345678', 'password', 'senha123', 'qwerty123', '123456789', 'abc12345'])(
    'rejeita senha comum da blocklist: %s',
    (password) => {
      const result = registerSchema.safeParse({ ...baseRegisterPayload, password });
      expect(result.success).toBe(false);
    },
  );

  it('aceita senha forte', () => {
    const result = registerSchema.safeParse({ ...baseRegisterPayload, password: 'SenhaForte1' });
    expect(result.success).toBe(true);
  });
});

describe('loginSchema - nao aplica a nova politica', () => {
  it('aceita senha curta no login (contas antigas)', () => {
    const result = loginSchema.safeParse({ email: 'user@test.com', password: '123456' });
    expect(result.success).toBe(true);
  });
});

describe('changePasswordSchema - politica de senha na nova senha', () => {
  it('rejeita nova senha fraca', () => {
    const result = changePasswordSchema.safeParse({ currentPassword: 'qualquer', newPassword: '12345678' });
    expect(result.success).toBe(false);
  });

  it('aceita nova senha forte', () => {
    const result = changePasswordSchema.safeParse({ currentPassword: 'qualquer', newPassword: 'NovaSenha1' });
    expect(result.success).toBe(true);
  });

  it('nao aplica a politica na senha atual', () => {
    const result = changePasswordSchema.safeParse({ currentPassword: '123', newPassword: 'NovaSenha1' });
    expect(result.success).toBe(true);
  });
});

describe('registerSchema - nome de exibicao', () => {
  const valid = { ...baseRegisterPayload, password: 'Senha1234x' };

  it('e opcional', () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it('remove espacos nas pontas', () => {
    const result = registerSchema.safeParse({ ...valid, displayName: '  Maria  ' });
    expect(result.success && result.data.displayName).toBe('Maria');
  });

  it.each(['', '   ', 'x'.repeat(101)])('rejeita nome invalido %#', (displayName) => {
    expect(registerSchema.safeParse({ ...valid, displayName }).success).toBe(false);
  });
});
