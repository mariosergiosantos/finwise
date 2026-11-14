import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';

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
});

function buildMultipartBody(fieldName: string, filename: string, contentType: string, data: Buffer) {
  const boundary = '----integration-test-boundary';
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    body: Buffer.concat([head, data, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function buildEmptyMultipartBody() {
  const boundary = '----integration-test-boundary-empty';
  return {
    body: Buffer.from(`--${boundary}--\r\n`),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

// PNG minimo real (assinatura completa + poucos bytes) para passar na checagem
// de magic bytes (achado 11 do pentest 2026-09-26).
const REAL_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Jornada: upload de avatar (multipart)', () => {
  it('faz upload de um PNG pequeno e persiste o data URL no perfil', async () => {
    const user = await registerUser(app);
    const { body, contentType } = buildMultipartBody('file', 'avatar.png', 'image/png', REAL_PNG_BUFFER);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    const responseBody = res.json();
    expect(responseBody.avatarUrl).toMatch(/^data:image\/png;base64,/);

    const profile = await prisma.profile.findUnique({ where: { userId: user.userId } });
    expect(profile?.avatarUrl).toBe(responseBody.avatarUrl);
  });

  it('rejeita requisição sem arquivo no corpo multipart (400)', async () => {
    const user = await registerUser(app);
    const { body, contentType } = buildEmptyMultipartBody();

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'Nenhum arquivo enviado.' });
  });

  it('rejeita tipo de arquivo não suportado (400)', async () => {
    const user = await registerUser(app);
    const pdfBuffer = Buffer.from('fake-pdf-content');
    const { body, contentType } = buildMultipartBody('file', 'doc.pdf', 'application/pdf', pdfBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.',
    });
  });

  it('rejeita HTML disfarcado de PNG via Content-Type falso (achado 11 - magic bytes)', async () => {
    const user = await registerUser(app);
    const htmlBuffer = Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf-8');
    const { body, contentType } = buildMultipartBody('file', 'avatar.png', 'image/png', htmlBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.',
    });

    const profile = await prisma.profile.findUnique({ where: { userId: user.userId } });
    expect(profile?.avatarUrl ?? null).toBeNull();
  });

  it('rejeita PNG real declarado como image/jpeg (mimetype nao bate com a assinatura)', async () => {
    const user = await registerUser(app);
    const { body, contentType } = buildMultipartBody('file', 'avatar.jpg', 'image/jpeg', REAL_PNG_BUFFER);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.',
    });
  });

  it('rejeita arquivo maior que 2MB mesmo dentro do limite do plugin (400)', async () => {
    const user = await registerUser(app);
    const bigBuffer = Buffer.alloc(3 * 1024 * 1024, 1);
    const { body, contentType } = buildMultipartBody('file', 'avatar.png', 'image/png', bigBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { ...authHeader(user.token), 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'Arquivo muito grande. Maximo 2 MB.' });
  });

  it('bloqueia upload de avatar sem token (401)', async () => {
    const pngBuffer = Buffer.from('fake-png-content');
    const { body, contentType } = buildMultipartBody('file', 'avatar.png', 'image/png', pngBuffer);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/avatar',
      headers: { 'content-type': contentType },
      payload: body,
    });

    expect(res.statusCode).toBe(401);
  });
});
