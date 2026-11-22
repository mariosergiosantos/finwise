import { FastifyReply, FastifyRequest } from 'fastify';
import { invoiceService } from './invoice.service';
import { invoiceParseFieldsSchema } from './invoice.schema';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { FeatureGateUnavailableError } from '../../middlewares/check-feature';

function isCsv(filename: string, mimetype: string): boolean {
  return mimetype === 'text/csv' || mimetype === 'application/csv' || filename.toLowerCase().endsWith('.csv');
}

/** Campos de texto que vieram antes do arquivo no multipart (`data.fields`); arquivos extras sao ignorados. */
function readTextFields(fields: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fields || typeof fields !== 'object') return result;
  for (const [name, entry] of Object.entries(fields as Record<string, unknown>)) {
    const part = Array.isArray(entry) ? entry[0] : entry;
    if (part && typeof part === 'object' && (part as { type?: unknown }).type === 'field') {
      const value = (part as { value?: unknown }).value;
      if (typeof value === 'string') result[name] = value;
    }
  }
  return result;
}

export class InvoiceController {
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    // O consentimento de IA so importa para quem tem IA: o plano Gratuito importa CSV sem ela (as
    // categorias saem das regras do usuario ou caem em "Nao Classificado"), e o consentimento vem
    // desligado por padrao.
    if (await transactionCategorizer.hasAccess(userId)) {
      const hasConsent = await invoiceService.checkAiConsent(userId);
      if (!hasConsent) {
        return reply.status(403).send({
          message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
          code: 'AI_PROCESSING_DISABLED',
        });
      }
    }

    request.log.info(
      { userId, contentType: request.headers['content-type'] },
      'Invoice parse request received',
    );

    let data: Awaited<ReturnType<typeof request.file>>;
    try {
      data = await request.file();
    } catch (error) {
      request.log.error({ error }, 'Error extracting file from request');
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    if (!data) {
      return reply.status(400).send({ message: 'Nenhum arquivo encontrado no campo "file".' });
    }

    // CSV e liberado para todos os planos; PDF segue no recurso invoice_parsing (Pro/Familia).
    if (!isCsv(data.filename, data.mimetype)) {
      let hasAccess: boolean;
      try {
        hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.INVOICE_PARSING);
      } catch (error) {
        request.log.warn({ error: error instanceof Error ? error.message : String(error) }, 'Feature gate lookup failed');
        throw new FeatureGateUnavailableError();
      }
      if (!hasAccess) {
        return reply.status(402).send({
          message: 'Esta funcionalidade requer um plano superior.',
          featureKey: FEATURE_KEYS.INVOICE_PARSING,
          upgradeHint: 'Importar PDF requer o plano Pro ou Familia. O plano Gratuito importa arquivos CSV.',
        });
      }
    }

    const parsedFields = invoiceParseFieldsSchema.safeParse(readTextFields(data.fields));
    if (!parsedFields.success) {
      return reply.status(400).send({ message: parsedFields.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    const fileBuffer = await data.toBuffer();

    if (fileBuffer.length === 0) {
      return reply.status(400).send({ message: 'Arquivo vazio.' });
    }

    const result = await invoiceService.parseInvoice(userId, fileBuffer, data.mimetype, data.filename, parsedFields.data);

    if ('accountNotFound' in result) {
      return reply.status(400).send({ message: 'Conta informada não encontrada.' });
    }

    if ('tooManyRows' in result) {
      return reply.status(413).send({
        message: `O arquivo tem ${result.found.toLocaleString('pt-BR')} lançamentos, mais que o máximo de ${result.max.toLocaleString('pt-BR')} por arquivo. Divida o arquivo por período e envie de novo.`,
        code: 'INVOICE_TOO_MANY_ROWS',
        found: result.found,
        max: result.max,
      });
    }

    if ('parseError' in result) {
      request.log.error({ message: result.message }, 'Erro ao parsear arquivo');
      return reply.status(422).send({
        message: 'Nao foi possivel extrair transacoes do arquivo. Verifique o formato.',
      });
    }

    if ('noTransactions' in result) {
      return reply.status(422).send({
        message: 'Nenhuma transacao encontrada no arquivo. Verifique se o formato e suportado.',
      });
    }

    return reply.status(200).send(result);
  }
}
