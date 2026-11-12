import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha obrigatória'),
});

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  admin: z.object({
    id: z.string(),
    email: z.string(),
    role: z.string(),
  }),
});

export const refreshResponseSchema = z.object({
  accessToken: z.string(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Email inválido'),
});

export const forgotPasswordResponseSchema = z.object({
  message: z.string(),
  resendAvailableIn: z.number(),
});

export const resetPasswordSchema = z.object({
  email: z.string().email('Email inválido'),
  code: z.string().regex(/^\d{6}$/, 'O código deve ter 6 dígitos'),
  // Mesma regra de admins.schema.ts (resetPasswordSchema / criacao de admin).
  newPassword: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
