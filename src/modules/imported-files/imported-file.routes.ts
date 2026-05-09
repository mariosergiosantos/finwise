import { FastifyInstance } from 'fastify';
import { ImportedFileController } from './imported-file.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';

export async function importedFileRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Listar histórico de importações',
      security: [{ bearerAuth: [] }],
    }
  }, ImportedFileController.list);

  typedApp.post('/', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Registrar nova importação no histórico',
      security: [{ bearerAuth: [] }],
    }
  }, ImportedFileController.create);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Excluir importação e transações vinculadas',
      security: [{ bearerAuth: [] }],
    }
  }, ImportedFileController.delete);
}
