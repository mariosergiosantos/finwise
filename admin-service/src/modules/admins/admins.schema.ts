import { z } from 'zod';

export const adminIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const createAdminSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
  role: z.enum(['SUPERADMIN', 'SUPPORT']).default('SUPPORT'),
});

export const updateAdminSchema = z.object({
  role: z.enum(['SUPERADMIN', 'SUPPORT']).optional(),
  isActive: z.boolean().optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Pelo menos um campo deve ser fornecido' },
);

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
});

export const adminResponseSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  role: z.string(),
  isActive: z.boolean(),
  lastLoginAt: z.date().nullable(),
  createdAt: z.date(),
});

export type AdminIdParam = z.infer<typeof adminIdParamSchema>;
export type CreateAdminInput = z.infer<typeof createAdminSchema>;
export type UpdateAdminInput = z.infer<typeof updateAdminSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
