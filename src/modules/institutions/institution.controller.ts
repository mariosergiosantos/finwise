import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { InstitutionService } from './institution.service';
import {
  createInstitutionSchema,
  createProductSchema,
  institutionParamsSchema,
  productParamsSchema,
  updateInstitutionSchema,
  updateProductSchema,
} from './institution.schema';

const service = new InstitutionService();

export class InstitutionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const institutions = await service.findAll(userId);
    return reply.send(institutions);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof createInstitutionSchema> }>,
    reply: FastifyReply
  ) {
    const body = createInstitutionSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    try {
      const institution = await service.create(body, userId);
      return reply.status(201).send(institution);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Já existe uma instituição com esse nome' });
      }
      throw err;
    }
  }

  static async update(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema>; Body: z.infer<typeof updateInstitutionSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = updateInstitutionSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    try {
      const institution = await service.update(id, body, userId);
      return reply.send(institution);
    } catch (err: any) {
      if (err?.code === 'P2025') {
        return reply.status(404).send({ message: 'Instituição não encontrada' });
      }
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Já existe uma instituição com esse nome' });
      }
      throw err;
    }
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const result = await service.delete(id, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Instituição não encontrada' });

    return reply.status(204).send();
  }

  static async createProduct(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema>; Body: z.infer<typeof createProductSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = createProductSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.createProduct(id, body, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Instituição não encontrada' });
    return reply.status(201).send(result.product);
  }

  static async updateProduct(
    request: FastifyRequest<{ Params: z.infer<typeof productParamsSchema>; Body: z.infer<typeof updateProductSchema> }>,
    reply: FastifyReply
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const body = updateProductSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.updateProduct(id, productId, body, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Produto não encontrado' });
    return reply.send(result.product);
  }

  static async deleteProduct(
    request: FastifyRequest<{ Params: z.infer<typeof productParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };
    const result = await service.deleteProduct(id, productId, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Produto não encontrado' });
    return reply.status(204).send();
  }
}
