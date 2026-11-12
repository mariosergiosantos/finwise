import { z } from 'zod';

export const updateConsentsSchema = z.object({
  cookiesFunctional: z.boolean().optional().describe('Cookies funcionais'),
  cookiesAnalytics: z.boolean().optional().describe('Cookies analiticos'),
  marketingEmails: z.boolean().optional().describe('E-mails de marketing'),
  aiProcessing: z.boolean().optional().describe('Processamento de dados por IA'),
  openFinance: z.boolean().optional().describe('Compartilhamento de dados bancarios via Open Finance'),
});

export const downloadParamsSchema = z.object({
  id: z.string().uuid().describe('ID da solicitacao de exportacao'),
});
