import { z } from 'zod';

export const connectTokenSchema = z.object({
  connectionId: z.string().uuid().optional().describe('Conexao a reconectar; omitido para criar uma nova'),
});

export const confirmConnectionSchema = z.object({
  itemId: z.string().uuid().describe('Item devolvido pelo widget'),
});

export const idParamsSchema = z.object({ id: z.string().uuid() });

export const removeConnectionQuerySchema = z.object({
  keepData: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true')
    .describe('Mantem contas e transacoes como historico apos desconectar'),
});

export const userParamsSchema = z.object({ userId: z.string().uuid() });
