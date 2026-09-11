import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  createInstitutionSchema,
  createProductSchema,
  institutionParamsSchema,
  productParamsSchema,
  updateInstitutionSchema,
  updateProductSchema,
} from './institution.schema';
import { InstitutionService } from './institution.service';

const institutionService = new InstitutionService();

export class InstitutionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const institutions = await institutionService.findAll(request.user.sub);
    return reply.send(institutions);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof createInstitutionSchema> }>,
    reply: FastifyReply,
  ) {
    const body = createInstitutionSchema.parse(request.body);

    try {
      const institution = await institutionService.create(body, request.user.sub);
      return reply.status(201).send(institution);
    } catch (error: any) {
      if (error?.code === 'P2002') {
        return reply.status(409).send({ message: 'Institution already exists for this user' });
      }

      throw error;
    }
  }

  static async update(
    request: FastifyRequest<{
      Params: z.infer<typeof institutionParamsSchema>;
      Body: z.infer<typeof updateInstitutionSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = updateInstitutionSchema.parse(request.body);

    try {
      const result = await institutionService.update(id, body, request.user.sub);

      if ('notFound' in result) {
        return reply.status(404).send({ message: 'Institution not found' });
      }

      return reply.send(result);
    } catch (error: any) {
      if (error?.code === 'P2002') {
        return reply.status(409).send({ message: 'Institution already exists for this user' });
      }

      throw error;
    }
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof institutionParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const result = await institutionService.delete(id, request.user.sub);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Institution not found' });
    }

    return reply.status(204).send();
  }

  static async createProduct(
    request: FastifyRequest<{
      Params: z.infer<typeof institutionParamsSchema>;
      Body: z.infer<typeof createProductSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = institutionParamsSchema.parse(request.params);
    const body = createProductSchema.parse(request.body);
    const result = await institutionService.createProduct(id, body, request.user.sub);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Institution not found' });
    }

    return reply.status(201).send(result.product);
  }

  static async updateProduct(
    request: FastifyRequest<{
      Params: z.infer<typeof productParamsSchema>;
      Body: z.infer<typeof updateProductSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const body = updateProductSchema.parse(request.body);
    const result = await institutionService.updateProduct(id, productId, body, request.user.sub);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Product not found' });
    }

    return reply.send(result.product);
  }

  static async deleteProduct(
    request: FastifyRequest<{ Params: z.infer<typeof productParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { id, productId } = productParamsSchema.parse(request.params);
    const result = await institutionService.deleteProduct(id, productId, request.user.sub);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Product not found' });
    }

    return reply.status(204).send();
  }
}
