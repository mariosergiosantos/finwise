import { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from './auth.schema';
import { internalUserByEmailQuerySchema } from '../internal/internal-users.schema';

// AUTH-02: o e-mail e normalizado (trim + minusculas) ja na borda.
describe('e-mail normalizado nos schemas', () => {
  it('register apara e poe em minusculas', () => {
    const parsed = registerSchema.parse({
      email: '  Ana.QA@Example.com ',
      password: 'senha-forte1',
      currency: 'BRL',
      termsAcceptedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(parsed.email).toBe('ana.qa@example.com');
  });

  it('login apara e poe em minusculas', () => {
    expect(loginSchema.parse({ email: ' Ana.QA@Example.COM', password: 'x' }).email).toBe('ana.qa@example.com');
  });

  it('forgot e reset normalizam', () => {
    expect(forgotPasswordSchema.parse({ email: 'A@B.com ' }).email).toBe('a@b.com');
    expect(
      resetPasswordSchema.parse({ email: 'A@B.com', code: '123456', newPassword: 'senha-forte1' }).email,
    ).toBe('a@b.com');
  });

  it('consulta interna por e-mail normaliza', () => {
    expect(internalUserByEmailQuerySchema.parse({ email: 'Ana@X.com' }).email).toBe('ana@x.com');
  });

  it('continua rejeitando e-mail invalido', () => {
    expect(loginSchema.safeParse({ email: 'nao-e-email', password: 'x' }).success).toBe(false);
  });
});
