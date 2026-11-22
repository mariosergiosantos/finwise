import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CategoryService } from './category.service';
import {
  categoryParamsSchema,
  categoryVisibilityBodySchema,
  categoryVisibilityParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from './category.schema';

const service = new CategoryService();

export class CategoryController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const tree = await service.findTree(userId);
    return reply.send(tree);
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof categoryParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = categoryParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const category = await service.findById(id, userId);
    if (!category) {
      return reply.status(404).send({ message: 'Categoria nao encontrada' });
    }

    return reply.send(category);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof createCategorySchema> }>,
    reply: FastifyReply,
  ) {
    const body = createCategorySchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    try {
      const category = await service.create(body, userId);
      return reply.status(201).send(category);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Ja existe uma categoria com esse nome neste contexto' });
      }
      throw err;
    }
  }

  static async update(
    request: FastifyRequest<{
      Params: z.infer<typeof categoryParamsSchema>;
      Body: z.infer<typeof updateCategorySchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = categoryParamsSchema.parse(request.params);
    const body = updateCategorySchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    try {
      const category = await service.update(id, body, userId);
      return reply.send(category);
    } catch (err: any) {
      if (err?.code === 'P2025') {
        return reply.status(404).send({ message: 'Categoria nao encontrada ou nao pode ser editada' });
      }
      if (err?.code === 'P2002') {
        return reply.status(409).send({ message: 'Ja existe uma categoria com esse nome neste contexto' });
      }
      throw err;
    }
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof categoryParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = categoryParamsSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const result = await service.delete(id, userId);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Categoria nao encontrada' });
    }
    if ('forbidden' in result) {
      return reply.status(403).send({ message: 'Categorias do sistema nao podem ser removidas' });
    }
    if ('conflict' in result) {
      return reply.status(409).send({
        message: result.conflict === 'children'
          ? 'Exclua ou mova as subcategorias antes de excluir esta categoria'
          : 'Categoria em uso por transacoes existentes',
      });
    }

    return reply.status(204).send();
  }

  static async getVisibility(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const visibility = await service.findVisibility(userId);
    return reply.send(visibility);
  }

  static async setVisibility(
    request: FastifyRequest<{
      Params: z.infer<typeof categoryVisibilityParamsSchema>;
      Body: z.infer<typeof categoryVisibilityBodySchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = categoryVisibilityParamsSchema.parse(request.params);
    const { hidden } = categoryVisibilityBodySchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const result = await service.setVisibility(id, hidden, userId);
    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Categoria de sistema nao encontrada' });
    }

    return reply.status(204).send();
  }
}
