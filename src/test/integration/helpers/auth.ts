import type { FastifyInstance } from 'fastify';

export const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';

export function serviceHeader(): { 'x-service-token': string } {
  return { 'x-service-token': process.env.SERVICE_TOKEN ?? 'integration-service-token-0123456789' };
}

export function bearerHeader(app: FastifyInstance, userId: string = TEST_USER_ID): { authorization: string } {
  const token = (app as unknown as { jwt: { sign: (p: object) => string } }).jwt.sign({ sub: userId });
  return { authorization: `Bearer ${token}` };
}

export const sampleCategories = [
  { id: 'cat-alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'sub-restaurantes', name: 'Restaurantes', parent_id: 'cat-alimentacao' },
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-outros-nc', name: 'Outros/Não Classificado', parent_id: 'cat-outros' },
];
