import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { InstitutionController } from './institution.controller';
import { createInstitutionSchema, updateInstitutionSchema } from './institution.schema';

export async function institutionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Institutions'],
      summary: 'Listar instituicoes',
      security: [{ bearerAuth: [] }],
    },
  }, InstitutionController.list);

  typedApp.post('/', {
    schema: {
      tags: ['Institutions'],
      summary: 'Criar instituicao',
      security: [{ bearerAuth: [] }],
      body: createInstitutionSchema,
    },
  }, InstitutionController.create);

  typedApp.put('/:id', {
    schema: {
      tags: ['Institutions'],
      summary: 'Atualizar instituicao',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: updateInstitutionSchema,
    },
  }, InstitutionController.update);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Institutions'],
      summary: 'Excluir instituicao (somente sem contas vinculadas)',
      security: [{ bearerAuth: [] }],
      params: z.object({ id: z.string().uuid() }),
      body: z.any().optional(),
    },
  }, InstitutionController.delete);
}
