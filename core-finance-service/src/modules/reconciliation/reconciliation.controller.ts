import type { FastifyReply, FastifyRequest } from 'fastify';
import { applyFieldsSchema, previewFieldsSchema } from './reconciliation.schema';
import { ReconciliationError, reconciliationService } from './reconciliation.service';
import { StatementReadError } from './statement-types';

type Upload = { fields: Record<string, string>; file?: { buffer: Buffer; filename: string } };

/** Os campos podem vir antes ou depois do arquivo: le todas as partes. */
async function readUpload(request: FastifyRequest): Promise<Upload> {
  const fields: Record<string, string> = {};
  let file: Upload['file'];

  for await (const part of request.parts()) {
    if (part.type === 'file') {
      file = { buffer: await part.toBuffer(), filename: part.filename };
    } else if (typeof part.value === 'string') {
      fields[part.fieldname] = part.value;
    }
  }

  return { fields, file };
}

function sendFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof StatementReadError) {
    return reply.status(422).send({ message: error.message, ...(error.line ? { line: error.line } : {}) });
  }
  if (error instanceof ReconciliationError) {
    return reply.status(error.statusCode).send({ message: error.message });
  }
  throw error;
}

export class ReconciliationController {
  static async preview(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    let upload: Upload;
    try {
      upload = await readUpload(request);
    } catch (error) {
      request.log.warn({ error }, 'Falha ao ler o upload da conciliacao');
      return reply.status(400).send({ message: 'Não consegui ler o arquivo enviado.' });
    }
    if (!upload.file) return reply.status(400).send({ message: 'Nenhum arquivo enviado no campo "file".' });

    const parsed = previewFieldsSchema.safeParse(upload.fields);
    if (!parsed.success) {
      return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    try {
      const result = await reconciliationService.preview({
        userId,
        accountId: parsed.data.accountId,
        month: parsed.data.month,
        year: parsed.data.year,
        statementTotalCents: parsed.data.statementTotal,
        file: upload.file,
      });
      return reply.status(200).send(result);
    } catch (error) {
      return sendFailure(reply, error);
    }
  }

  static async apply(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    let upload: Upload;
    try {
      upload = await readUpload(request);
    } catch (error) {
      request.log.warn({ error }, 'Falha ao ler o upload da conciliacao');
      return reply.status(400).send({ message: 'Não consegui ler o arquivo enviado.' });
    }
    if (!upload.file) return reply.status(400).send({ message: 'Nenhum arquivo enviado no campo "file".' });

    const parsed = applyFieldsSchema.safeParse(upload.fields);
    if (!parsed.success) {
      return reply.status(400).send({ message: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    try {
      const result = await reconciliationService.apply({
        userId,
        accountId: parsed.data.accountId,
        month: parsed.data.month,
        year: parsed.data.year,
        statementTotalCents: parsed.data.statementTotal,
        addLines: parsed.data.addLines,
        excludeIds: parsed.data.excludeIds,
        file: upload.file,
      });
      return reply.status(200).send(result);
    } catch (error) {
      return sendFailure(reply, error);
    }
  }
}
