import { FastifyReply, FastifyRequest } from 'fastify';
import { invoiceService } from './invoice.service';

export class InvoiceController {
  /**
   * POST /invoices/parse
   *
   * Recebe um arquivo PDF ou CSV de fatura de cartão de crédito,
   * extrai as transações usando regex/pdf-parse, categoriza via esquema híbrido
   * (Histórico + Cache + IA), e retorna o JSON das transações para revisão no frontend.
   *
   * Não salva nada no banco — o frontend salva no banco após revisão.
   */
  static async parse(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const hasConsent = await invoiceService.checkAiConsent(userId);
    if (!hasConsent) {
      return reply.status(403).send({
        message: 'O processamento de dados por IA está desativado nas suas configurações de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
    }

    request.log.info(
      { userId, contentType: request.headers['content-type'] },
      'Invoice parse request received'
    );

    // Leitura de arquivo — HTTP concern, fica no controller
    let data: Awaited<ReturnType<typeof request.file>>;
    try {
      data = await request.file();
    } catch (err) {
      request.log.error({ error: err }, 'Error extracting file from request');
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    if (!data) {
      return reply.status(400).send({ message: 'Nenhum arquivo encontrado no campo "file".' });
    }

    const fileBuffer = await data.toBuffer();

    if (fileBuffer.length === 0) {
      return reply.status(400).send({ message: 'Arquivo vazio.' });
    }

    // Delegar orquestração ao service
    const result = await invoiceService.parseInvoice(userId, fileBuffer, data.mimetype, data.filename);

    if ('parseError' in result) {
      request.log.error({ message: result.message }, 'Erro ao parsear arquivo');
      return reply.status(422).send({
        message: 'Não foi possível extrair transações do arquivo. Verifique o formato.'
      });
    }

    if ('noTransactions' in result) {
      return reply.status(422).send({
        message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.'
      });
    }

    return reply.status(200).send(result);
  }
}
