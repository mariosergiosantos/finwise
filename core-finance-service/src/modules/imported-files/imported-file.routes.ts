import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ImportedFileController } from './imported-file.controller';

export async function importedFileRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Listar historico de importacoes',
      security: [{ bearerAuth: [] }],
    },
  }, ImportedFileController.list);

  typedApp.post('/', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Registrar nova importacao no historico',
      security: [{ bearerAuth: [] }],
    },
  }, ImportedFileController.create);

  typedApp.delete('/:id', {
    schema: {
      tags: ['Imported Files'],
      summary: 'Excluir importacao e transacoes vinculadas',
      security: [{ bearerAuth: [] }],
    },
  }, ImportedFileController.delete);
}
