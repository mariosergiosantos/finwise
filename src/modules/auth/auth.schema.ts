import { z } from 'zod';
import { PlanType } from '../../generated/billing-client';

export const registerSchema = z.object({
  email: z.string().email().describe('Endereco de e-mail valido'),
  password: z.string().min(6).describe('Senha com no minimo 6 caracteres'),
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
  email: z.string().email().describe('E-mail do usuario'),
  password: z.string().describe('Senha do usuario'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().describe('Refresh token opaco para renovar o access token'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().describe('Refresh token a ser revogado'),
});

export const updateMeSchema = z.object({
  displayName: z.string().min(1).max(100).optional().describe('Nome de exibicao'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().describe('Senha atual'),
  newPassword: z.string().min(6).describe('Nova senha com no minimo 6 caracteres'),
});

export const updateCurrentPlanSchema = z.object({
  planType: z.nativeEnum(PlanType).describe('Plano selecionado pelo usuario'),
});
