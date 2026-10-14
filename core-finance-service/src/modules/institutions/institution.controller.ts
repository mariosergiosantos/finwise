import type { FastifyReply, FastifyRequest } from 'fastify';
import { createInstitutionSchema, institutionParamsSchema, updateInstitutionSchema } from './institution.schema';
import { institutionService } from './institution.service';

const DUPLICATE_MESSAGE = 'Ja existe uma instituicao com este nome.';
const NOT_FOUND_MESSAGE = 'Instituicao nao encontrada.';

export class InstitutionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await institutionService.list(userId));
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const data = createInstitutionSchema.parse(request.body);

    const result = await institutionService.create(userId, data);

    if ('duplicate' in result) {
      return reply.status(409).send({ message: DUPLICATE_MESSAGE });
    }

    return reply.status(201).send(result);
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = institutionParamsSchema.parse(request.params);
    const data = updateInstitutionSchema.parse(request.body);

    const result = await institutionService.update(userId, id, data);

    if ('notFound' in result) {
      return reply.status(404).send({ message: NOT_FOUND_MESSAGE });
    }

    if ('duplicate' in result) {
      return reply.status(409).send({ message: DUPLICATE_MESSAGE });
    }

    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = institutionParamsSchema.parse(request.params);

    const result = await institutionService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: NOT_FOUND_MESSAGE });
    }

    if ('conflict' in result) {
      return reply.status(409).send({
        message: 'Instituicao possui contas vinculadas. Mova ou exclua as contas antes de exclui-la.',
      });
    }

    return reply.status(204).send();
  }
}
