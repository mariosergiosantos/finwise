import { FastifyReply, FastifyRequest } from 'fastify';
import { invoiceService } from './invoice.service';

export class InvoiceController {
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const hasConsent = await invoiceService.checkAiConsent(userId);
    if (!hasConsent) {
      return reply.status(403).send({
        message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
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

    const fileBuffer = await data.toBuffer();

    if (fileBuffer.length === 0) {
      return reply.status(400).send({ message: 'Arquivo vazio.' });
    }

    const result = await invoiceService.parseInvoice(userId, fileBuffer, data.mimetype, data.filename);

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
