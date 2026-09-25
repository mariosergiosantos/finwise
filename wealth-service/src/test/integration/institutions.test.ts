import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeProUser } from './helpers/auth';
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

async function createInstitution(token: string, overrides: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/institutions',
    headers: authHeader(token),
    payload: { name: 'Nubank', sigla: 'NU', color: '#820ad1', ...overrides },
  });
}

describe('Jornada: autenticacao de instituicoes', () => {
  it('rejeita acesso sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/institutions' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: CRUD de instituicao', () => {
  it('cria, lista, atualiza e exclui', async () => {
    const user = await makeProUser(app);

    const created = await createInstitution(user.token);
    expect(created.statusCode).toBe(201);
    const inst = created.json();
    expect(inst).toMatchObject({ name: 'Nubank', sigla: 'NU', color: '#820ad1' });
    expect(inst.products).toEqual([]);
    const id = inst.id;

    const row = await prisma.institution.findUnique({ where: { id } });
    expect(row?.userId).toBe(user.userId);

    const listed = await app.inject({
      method: 'GET',
      url: '/institutions',
      headers: authHeader(user.token),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toHaveLength(1);

    const updated = await app.inject({
      method: 'PUT',
      url: `/institutions/${id}`,
      headers: authHeader(user.token),
      payload: { name: 'Nubank PJ', color: '#000000' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ name: 'Nubank PJ', color: '#000000' });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/institutions/${id}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.institution.count({ where: { id } })).toBe(0);
  });

  it('rejeita instituicao duplicada para o mesmo usuario (409)', async () => {
    const user = await makeProUser(app);
    const first = await createInstitution(user.token);
    expect(first.statusCode).toBe(201);

    const dup = await createInstitution(user.token);
    expect(dup.statusCode).toBe(409);
  });

  it('rejeita corpo invalido (sigla longa demais) com 400', async () => {
    const user = await makeProUser(app);
    const res = await createInstitution(user.token, { sigla: 'TOOLONG' });
    expect(res.statusCode).toBe(400);
  });

  it('nao permite atualizar/excluir instituicao de outro usuario (404)', async () => {
    const owner = await makeProUser(app);
    const other = await makeProUser(app);
    const created = await createInstitution(owner.token);
    const id = created.json().id;

    const upd = await app.inject({
      method: 'PUT',
      url: `/institutions/${id}`,
      headers: authHeader(other.token),
      payload: { name: 'Hacked' },
    });
    expect(upd.statusCode).toBe(404);

    const del = await app.inject({
      method: 'DELETE',
      url: `/institutions/${id}`,
      headers: authHeader(other.token),
    });
    expect(del.statusCode).toBe(404);
  });
});

describe('Jornada: produtos da instituicao', () => {
  it('adiciona, atualiza e remove produto; lista reflete o vinculo', async () => {
    const user = await makeProUser(app);
    const created = await createInstitution(user.token);
    const instId = created.json().id;

    const product = await app.inject({
      method: 'POST',
      url: `/institutions/${instId}/products`,
      headers: authHeader(user.token),
      payload: { type: 'broker', nickname: 'Corretora XP' },
    });
    expect(product.statusCode).toBe(201);
    expect(product.json()).toMatchObject({ type: 'broker', nickname: 'Corretora XP' });
    const productId = product.json().id;

    // A listagem inclui o produto.
    const listed = await app.inject({
      method: 'GET',
      url: '/institutions',
      headers: authHeader(user.token),
    });
    expect(listed.json()[0].products).toHaveLength(1);

    const updated = await app.inject({
      method: 'PUT',
      url: `/institutions/${instId}/products/${productId}`,
      headers: authHeader(user.token),
      payload: { nickname: 'Corretora Atualizada' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().nickname).toBe('Corretora Atualizada');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/institutions/${instId}/products/${productId}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.institutionProduct.count({ where: { id: productId } })).toBe(0);
  });

  it('retorna 404 ao adicionar produto em instituicao inexistente', async () => {
    const user = await makeProUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/institutions/00000000-0000-0000-0000-000000000000/products',
      headers: authHeader(user.token),
      payload: { type: 'bank' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('rejeita produto com type invalido (400)', async () => {
    const user = await makeProUser(app);
    const created = await createInstitution(user.token);
    const instId = created.json().id;

    const res = await app.inject({
      method: 'POST',
      url: `/institutions/${instId}/products`,
      headers: authHeader(user.token),
      payload: { type: 'invalid_type' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('exclui produtos em cascata ao excluir a instituicao', async () => {
    const user = await makeProUser(app);
    const created = await createInstitution(user.token);
    const instId = created.json().id;
    await app.inject({
      method: 'POST',
      url: `/institutions/${instId}/products`,
      headers: authHeader(user.token),
      payload: { type: 'bank' },
    });

    await app.inject({
      method: 'DELETE',
      url: `/institutions/${instId}`,
      headers: authHeader(user.token),
    });
    expect(await prisma.institutionProduct.count({ where: { institutionId: instId } })).toBe(0);
  });
});
