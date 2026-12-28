import type { FastifyReply, FastifyRequest } from 'fastify';
import { refundCandidatesQuerySchema, refundLinkSchema, refundParamsSchema } from './refund.schema';
import { refundService } from './refund.service';

const userIdOf = (request: FastifyRequest) => (request.user as { sub: string }).sub;

export class RefundController {
  static async candidates(request: FastifyRequest, reply: FastifyReply) {
    const { id } = refundParamsSchema.parse(request.params);
    const { search } = refundCandidatesQuerySchema.parse(request.query);
    const result = await refundService.listCandidates(userIdOf(request), id, search);
    if ('notFound' in result) return reply.status(404).send({ message: 'Lançamento não encontrado.' });
    return reply.send(result);
  }

  static async link(request: FastifyRequest, reply: FastifyReply) {
    const { id } = refundParamsSchema.parse(request.params);
    const { originalIds } = refundLinkSchema.parse(request.body);
    const result = await refundService.link(userIdOf(request), id, originalIds);
    if ('notFound' in result) return reply.status(404).send({ message: 'Lançamento não encontrado.' });
    if ('conflict' in result) {
      return reply.status(409).send({
        message: 'Não foi possível vincular: o original precisa ser anterior, de sentido oposto e ter valor ainda não abatido.',
      });
    }
    return reply.status(204).send();
  }

  static async unlink(request: FastifyRequest, reply: FastifyReply) {
    const { id } = refundParamsSchema.parse(request.params);
    const result = await refundService.unlink(userIdOf(request), id);
    if ('notFound' in result) return reply.status(404).send({ message: 'Este lançamento não tem estorno vinculado.' });
    return reply.status(204).send();
  }
}
