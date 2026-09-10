import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { internalServiceHeader } from './helpers/auth';
import { resetWiremock } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

describe('Jornada interna (service token): categorias de sistema', () => {
  it('cria categoria de sistema (201) e lista em arvore', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/internal/admin/categories',
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Saude', transactionType: 'expense', ruleType: 'ESSENTIAL' },
    });
    expect(created.statusCode).toBe(201);
    const parentId = created.json().id;
    expect(created.json()).toMatchObject({ name: 'Saude', isSystem: true });

    const child = await app.inject({
      method: 'POST',
      url: '/internal/admin/categories',
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Farmacia', parentId, transactionType: 'expense' },
    });
    expect(child.statusCode).toBe(201);

    const tree = await app.inject({
      method: 'GET',
      url: '/internal/admin/categories',
      headers: internalServiceHeader('admin-service'),
    });
    expect(tree.statusCode).toBe(200);
    const saude = tree.json().find((c: { name: string }) => c.name === 'Saude');
    expect(saude.children).toHaveLength(1);
    expect(saude.children[0].name).toBe('Farmacia');
  });

  it('atualiza e exclui categoria de sistema', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/internal/admin/categories',
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Temp', transactionType: 'expense' },
    });
    const id = created.json().id;

    const patched = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/categories/${id}`,
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Renomeada' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().name).toBe('Renomeada');

    const del = await app.inject({
      method: 'DELETE',
      url: `/internal/admin/categories/${id}`,
      headers: internalServiceHeader('admin-service'),
    });
    expect(del.statusCode).toBe(204);
    expect(await prisma.category.count({ where: { id } })).toBe(0);
  });

  it('rejeita exclusao quando ha subcategorias (409)', async () => {
    const parent = await prisma.category.create({
      data: { name: 'ComFilho', isSystem: true, transactionType: 'expense' },
    });
    await prisma.category.create({
      data: { name: 'Filho', isSystem: true, parentId: parent.id, transactionType: 'expense' },
    });

    const del = await app.inject({
      method: 'DELETE',
      url: `/internal/admin/categories/${parent.id}`,
      headers: internalServiceHeader('admin-service'),
    });
    expect(del.statusCode).toBe(409);
  });

  it('rejeita requisicao sem service token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/admin/categories' });
    expect(res.statusCode).toBe(401);
  });

  it('rejeita chamada de servico nao autorizado (403) mesmo com JWT interno valido', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/internal/admin/categories',
      headers: internalServiceHeader('ai-service'),
    });
    expect(res.statusCode).toBe(403);
  });
});
