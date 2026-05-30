import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { seedAndLoginAdmin, uniqueEmail, authHeader } from './helpers/auth';

describe('Jornada: Gestão de administradores (SUPERADMIN)', () => {
  let app: FastifyInstance;
  let prisma: PrismaClient;

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  it('SUPERADMIN cria, lista e busca um novo administrador', async () => {
    const superAdmin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const newEmail = uniqueEmail('novo');

    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/admins',
      headers: authHeader(superAdmin.accessToken),
      payload: { email: newEmail, password: 'senha-super-segura-1', role: 'SUPPORT' },
    });

    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created).toMatchObject({ email: newEmail, role: 'SUPPORT', isActive: true });

    // persistido no banco com hash (nunca em texto puro)
    const stored = await prisma.adminUser.findUnique({ where: { id: created.id } });
    expect(stored).not.toBeNull();
    expect(stored?.passwordHash).not.toContain('senha-super-segura-1');

    // auditoria escrita
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'admin.created', targetId: created.id } });
    expect(audit).not.toBeNull();
    expect(audit?.adminId).toBe(superAdmin.id);

    // aparece na listagem (superAdmin atual + novo = 2)
    const listRes = await app.inject({
      method: 'GET',
      url: '/admin/admins',
      headers: authHeader(superAdmin.accessToken),
    });
    expect(listRes.statusCode).toBe(200);
    const list = listRes.json() as Array<{ id: string }>;
    expect(list.map((a) => a.id)).toContain(created.id);

    // busca por id
    const getRes = await app.inject({
      method: 'GET',
      url: `/admin/admins/${created.id}`,
      headers: authHeader(superAdmin.accessToken),
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().email).toBe(newEmail);
  });

  it('rejeita criação com email duplicado (409)', async () => {
    const superAdmin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const email = uniqueEmail('dup');

    const first = await app.inject({
      method: 'POST',
      url: '/admin/admins',
      headers: authHeader(superAdmin.accessToken),
      payload: { email, password: 'senha-super-segura-1', role: 'SUPPORT' },
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/admin/admins',
      headers: authHeader(superAdmin.accessToken),
      payload: { email, password: 'outra-senha-segura-1', role: 'SUPPORT' },
    });
    expect(second.statusCode).toBe(409);
  });

  it('SUPPORT não pode listar administradores (403)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'GET',
      url: '/admin/admins',
      headers: authHeader(support.accessToken),
    });
    expect(response.statusCode).toBe(403);
  });

  it('rejeita listagem sem token de admin (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/admins' });
    expect(response.statusCode).toBe(401);
  });
});
