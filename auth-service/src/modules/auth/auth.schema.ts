import { z } from 'zod';

// Bloqueio de senhas triviais conhecidas (achado 12 do pentest 2026-09-26).
// Lista curta e proposital: cobre os casos mais obvios, nao substitui o
// requisito de letra+numero acima.
const COMMON_PASSWORDS = new Set([
  '12345678',
  'password',
  'senha123',
  'qwerty123',
  '123456789',
  'abc12345',
]);

const strongPasswordSchema = z
  .string()
  .min(8, 'A senha deve ter no minimo 8 caracteres.')
  .refine((value) => /[A-Za-z]/.test(value) && /[0-9]/.test(value), {
    message: 'A senha deve conter ao menos uma letra e um numero.',
  })
  .refine((value) => !COMMON_PASSWORDS.has(value.toLowerCase()), {
    message: 'Essa senha e muito comum. Escolha outra.',
  })
  .describe('Senha com no minimo 8 caracteres, contendo letras e numeros');

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().describe('Endereco de e-mail valido'),
  password: strongPasswordSchema,
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe('Nome de exibicao (opcional); sem ele o app usa o inicio do e-mail'),
  currency: z.string().default('BRL').describe('Moeda padrao do usuario'),
  termsAcceptedAt: z
    .string()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), {
      message: 'termsAcceptedAt deve ser uma data ISO 8601 valida',
    })
    .describe('ISO 8601 datetime do aceite dos termos de uso'),
  termsVersion: z.string().optional().describe('Versao dos termos aceitos'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().describe('E-mail do usuario'),
  // Sem a nova politica: contas antigas com senha curta precisam continuar logando.
  password: z.string().describe('Senha do usuario'),
});

export const updateMeSchema = z.object({
  displayName: z.string().min(1).max(100).optional().describe('Nome de exibicao'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().describe('Senha atual'),
  newPassword: strongPasswordSchema.describe('Nova senha com no minimo 8 caracteres, contendo letras e numeros'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().describe('E-mail da conta que tera a senha recuperada'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().describe('E-mail da conta'),
  code: z.string().regex(/^\d{6}$/, 'O codigo deve ter 6 digitos.').describe('Codigo de 6 digitos recebido por e-mail'),
  newPassword: strongPasswordSchema.describe('Nova senha com no minimo 8 caracteres, contendo letras e numeros'),
});

export const confirmEmailSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'O codigo deve ter 6 digitos.').describe('Codigo de 6 digitos recebido por e-mail'),
});
