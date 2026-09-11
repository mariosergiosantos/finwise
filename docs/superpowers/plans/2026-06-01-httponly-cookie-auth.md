# HttpOnly Cookie Auth — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar tokens de auth de `localStorage` para cookie HttpOnly (refresh token) + variável de módulo em memória (access token) nos 4 serviços afetados, eliminando a exposição de tokens a ataques XSS.

**Architecture:** O refresh token passa a ser setado pelo backend via `Set-Cookie: HttpOnly; Secure; SameSite=Lax` em login/registro/refresh, lido do cookie no endpoint de refresh e apagado no logout. O access token fica em uma variável de módulo exportada em `api.ts` (sem persistência entre recarregamentos de página); na montagem do SPA, `tryRefresh()` é chamada e restaura o token via cookie. Nenhum token fica em `localStorage`.

**Tech Stack:** Fastify 5, `@fastify/cookie`, TypeScript, Zod v4, Jest (`app.inject()`), React 18/19, Vitest, `@testing-library/react`

**Spec:** `docs/superpowers/specs/2026-06-01-httponly-cookie-auth-design.md`

---

## Mapa de arquivos

| Serviço | Arquivo | Ação |
|---|---|---|
| auth-service | `src/app.ts` | Modificar — registrar cookie plugin + `credentials: true` no CORS |
| auth-service | `src/modules/auth/auth.schema.ts` | Modificar — remover `refreshToken` dos schemas de refresh/logout |
| auth-service | `src/modules/auth/auth.routes.ts` | Modificar — remover body schema de refresh e logout |
| auth-service | `src/modules/auth/auth.controller.ts` | Modificar — set/read/clear cookie |
| auth-service | `src/modules/auth/auth.controller.test.ts` | Criar — testes unitários de controller |
| auth-service | `src/test/integration/helpers/auth.ts` | Modificar — extrair refresh token do cookie |
| auth-service | `src/test/integration/auth-lifecycle.test.ts` | Modificar — assertions de cookie |
| admin-service | `src/app.ts` | Modificar — registrar cookie plugin |
| admin-service | `src/modules/admin-auth/admin-auth.schema.ts` | Modificar — remover refreshToken dos schemas |
| admin-service | `src/modules/admin-auth/admin-auth.routes.ts` | Modificar — remover body schema de refresh/logout |
| admin-service | `src/modules/admin-auth/admin-auth.controller.ts` | Modificar — set/read/clear cookie |
| admin-service | `src/modules/admin-auth/admin-auth.controller.test.ts` | Criar — testes unitários de controller |
| finwise-hub | `src/lib/api.ts` | Modificar — memória, `credentials:'include'`, exportar `setAccessToken`/`tryRefresh` |
| finwise-hub | `src/test/lib/api.test.ts` | Modificar — remover localStorage, adicionar assertions de credentials |
| finwise-hub | `src/hooks/useAuth.tsx` | Modificar — usar `tryRefresh` na montagem, `setAccessToken` em login/logout |
| finwise-hub | `src/test/hooks/useAuth.test.tsx` | Modificar — remover localStorage, mockar `tryRefresh`/`setAccessToken` |
| admin-hub | `src/lib/api.ts` | Modificar — mesmo padrão de finwise-hub |
| admin-hub | `src/hooks/useAdminAuth.tsx` | Modificar — mesmo padrão de finwise-hub |
| admin-hub | `src/hooks/useAdminAuth.test.tsx` | Modificar — remover localStorage, mockar tryRefresh/setAccessToken |

---

## Task 1: auth-service — instalar @fastify/cookie e configurar app.ts

**Files:**
- Modify: `auth-service/src/app.ts`

- [ ] **Step 1: Instalar @fastify/cookie**

```bash
cd auth-service
npm install @fastify/cookie
```

Esperado: pacote adicionado a `package.json` > `dependencies`.

- [ ] **Step 2: Verificar instalação**

```bash
npm test -- --testPathPattern="auth.service.test" --passWithNoTests
```

Esperado: testes existentes passam sem regressão.

- [ ] **Step 3: Registrar plugin e atualizar CORS em `src/app.ts`**

Adicionar import no início do arquivo:
```ts
import cookie from '@fastify/cookie';
```

Registrar o plugin logo após `app.register(helmet)`:
```ts
app.register(cookie);
```

Atualizar o registro de CORS para incluir `credentials: true`:
```ts
app.register(cors, {
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
});
```

- [ ] **Step 4: Confirmar que os testes existentes ainda passam**

```bash
npm test
```

Esperado: todos os testes passam.

- [ ] **Step 5: Commit**

```bash
git add auth-service/package.json auth-service/package-lock.json auth-service/src/app.ts
git commit -m "feat(auth-service): instalar @fastify/cookie e configurar CORS credentials"
```

---

## Task 2: auth-service — testes de controller (TDD, fase vermelha)

**Files:**
- Create: `auth-service/src/modules/auth/auth.controller.test.ts`

- [ ] **Step 1: Criar arquivo de testes com casos falhos**

Criar `auth-service/src/modules/auth/auth.controller.test.ts`:

```ts
jest.mock('./auth.service', () => ({
  authService: {
    registerUser: jest.fn(),
    loginUser: jest.fn(),
    refreshTokens: jest.fn(),
    revokeRefreshToken: jest.fn(),
    buildAccessTokenClaims: jest.fn(),
  },
}));

import { authService } from './auth.service';
import { AuthController } from './auth.controller';

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    jwtSign: jest.fn().mockResolvedValue('mock-access-token'),
    setCookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
  };
}

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    cookies: {},
    log: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

describe('AuthController.login', () => {
  it('seta cookie refresh_token HttpOnly e retorna token no body', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      email: 'user@test.com',
      refreshToken: 'raw-refresh-token',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'user-1',
      email: 'user@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({ body: { email: 'user@test.com', password: 'pass' } });

    await AuthController.login(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'raw-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    expect(reply.status).toHaveBeenCalledWith(200);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('token', 'mock-access-token');
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 400 para credenciais inválidas', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({ invalidCredentials: true });
    const reply = createReply();
    const request = createRequest({ body: { email: 'x@x.com', password: 'wrong' } });

    await AuthController.login(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.setCookie).not.toHaveBeenCalled();
  });
});

describe('AuthController.register', () => {
  it('seta cookie refresh_token e retorna token no body', async () => {
    (authService.registerUser as jest.Mock).mockResolvedValue({
      userId: 'new-user',
      email: 'new@test.com',
      refreshToken: 'new-refresh-token',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'new-user',
      email: 'new@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({
      body: { email: 'new@test.com', password: 'pass', currency: 'BRL', termsAcceptedAt: '2026-01-01T00:00:00.000Z' },
    });

    await AuthController.register(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'new-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    expect(reply.status).toHaveBeenCalledWith(201);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).not.toHaveProperty('refreshToken');
  });
});

describe('AuthController.refresh', () => {
  it('lê refresh_token do cookie e retorna novo token no body', async () => {
    (authService.refreshTokens as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      email: 'user@test.com',
      newRefreshToken: 'rotated-refresh',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'user-1',
      email: 'user@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({ cookies: { refresh_token: 'existing-refresh' } });

    await AuthController.refresh(request as any, reply as any);

    expect(authService.refreshTokens).toHaveBeenCalledWith('existing-refresh');
    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'rotated-refresh',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('token', 'mock-access-token');
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 401 quando cookie refresh_token ausente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    await AuthController.refresh(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(authService.refreshTokens).not.toHaveBeenCalled();
  });
});

describe('AuthController.logout', () => {
  it('revoga token do cookie e limpa o cookie', async () => {
    (authService.revokeRefreshToken as jest.Mock).mockResolvedValue(undefined);

    const reply = createReply();
    const request = createRequest({ cookies: { refresh_token: 'token-to-revoke' } });

    await AuthController.logout(request as any, reply as any);

    expect(authService.revokeRefreshToken).toHaveBeenCalledWith('token-to-revoke');
    expect(reply.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/auth' });
    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('limpa o cookie mesmo sem refresh_token presente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    await AuthController.logout(request as any, reply as any);

    expect(authService.revokeRefreshToken).not.toHaveBeenCalled();
    expect(reply.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/auth' });
  });
});
```

- [ ] **Step 2: Rodar testes para confirmar falha**

```bash
npm test -- --testPathPattern="auth.controller.test"
```

Esperado: FAIL — `reply.setCookie is not a function` ou erros similares, pois o controller ainda não usa cookie.

---

## Task 3: auth-service — implementar mudanças (schema, routes, controller)

**Files:**
- Modify: `auth-service/src/modules/auth/auth.schema.ts`
- Modify: `auth-service/src/modules/auth/auth.routes.ts`
- Modify: `auth-service/src/modules/auth/auth.controller.ts`

- [ ] **Step 1: Atualizar `auth.schema.ts`**

Substituir os schemas de refresh e logout por schemas de body vazio:

```ts
import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email().describe('Endereco de e-mail valido'),
  password: z.string().min(6).describe('Senha com no minimo 6 caracteres'),
  currency: z.string().default('BRL').describe('Moeda padrao do usuario'),
  termsAcceptedAt: z
    .string()
    .refine((value) => !Number.isNaN(new Date(value).getTime()), {
      message: 'termsAcceptedAt deve ser uma data ISO 8601 valida',
    })
    .describe('ISO 8601 datetime do aceite dos termos de uso'),
  termsVersion: z.string().optional().describe('Versao dos termos aceitos'),
});

export const loginSchema = z.object({
  email: z.string().email().describe('E-mail do usuario'),
  password: z.string().describe('Senha do usuario'),
});

export const refreshSchema = z.object({});

export const logoutSchema = z.object({});

export const updateMeSchema = z.object({
  displayName: z.string().min(1).max(100).optional().describe('Nome de exibicao'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().describe('Senha atual'),
  newPassword: z.string().min(6).describe('Nova senha com no minimo 6 caracteres'),
});
```

- [ ] **Step 2: Atualizar `auth.routes.ts`**

Remover `body: refreshSchema` e `body: logoutSchema` das rotas de refresh e logout (o token agora vem do cookie, não do body):

```ts
import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AuthController } from './auth.controller';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateMeSchema,
} from './auth.schema';

export async function authRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post('/register', {
    config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Registrar novo usuario',
      description: 'Cria um novo usuario. Rate limit: 3 req/hora.',
      body: registerSchema,
    },
  }, AuthController.register);

  typedApp.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Autenticar usuario',
      description: 'Realiza login. Retorna JWT no body e seta refresh token em cookie HttpOnly.',
      body: loginSchema,
    },
  }, AuthController.login);

  typedApp.post('/refresh', {
    config: { rateLimit: { max: 10, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar access token',
      description: 'Le o cookie refresh_token, rotaciona e retorna novo JWT. Rate limit: 10 req/10min.',
    },
  }, AuthController.refresh);

  typedApp.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Encerrar sessao',
      description: 'Revoga o refresh token do cookie e apaga o cookie.',
    },
  }, AuthController.logout);

  typedApp.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Obter dados do usuario atual',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.me);

  typedApp.put('/me', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Atualizar perfil do usuario',
      body: updateMeSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.updateMe);

  typedApp.put('/password', {
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Alterar senha',
      body: changePasswordSchema,
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.changePassword);

  typedApp.post('/avatar', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: {
      tags: ['Auth'],
      summary: 'Upload de avatar',
      security: [{ bearerAuth: [] }],
    },
    preHandler: [app.authenticate],
  }, AuthController.uploadAvatar);
}
```

- [ ] **Step 3: Atualizar `auth.controller.ts`**

Substituir todo o conteúdo do arquivo:

```ts
import type { FastifyReply, FastifyRequest } from 'fastify';
import { authService } from './auth.service';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateMeSchema,
} from './auth.schema';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/auth',
  maxAge: 7 * 24 * 60 * 60, // 7 dias — alinhado ao TTL em auth.service.ts
};

async function signAccessToken(reply: FastifyReply, userId: string, email: string) {
  const claims = await authService.buildAccessTokenClaims(userId, email);
  return reply.jwtSign(claims);
}

export class AuthController {
  static async register(
    request: FastifyRequest<{ Body: typeof registerSchema._output }>,
    reply: FastifyReply,
  ) {
    const data = registerSchema.parse(request.body);
    request.log.debug({ email: data.email }, 'Registration attempt');

    const result = await authService.registerUser(data);

    if ('alreadyExists' in result) {
      return reply.status(400).send({ message: 'User already exists.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.refreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId, email: data.email }, 'User registered successfully');

    return reply.status(201).send({
      userId: result.userId,
      token,
      message: 'Registration successful',
    });
  }

  static async login(
    request: FastifyRequest<{ Body: typeof loginSchema._output }>,
    reply: FastifyReply,
  ) {
    const { email, password } = loginSchema.parse(request.body);
    request.log.debug({ email }, 'Login attempt');

    const result = await authService.loginUser(email, password);

    if ('invalidCredentials' in result || 'accountDeleted' in result) {
      request.log.warn({ email }, 'Login failed');
      return reply.status(400).send({ message: 'Invalid credentials.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.refreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId, email }, 'User authenticated successfully');

    return reply.status(200).send({ token });
  }

  static async refresh(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken = request.cookies['refresh_token'];
    if (!refreshToken) {
      request.log.warn('Tentativa de refresh sem cookie');
      return reply.status(401).send({ message: 'Refresh token não encontrado.' });
    }

    const result = await authService.refreshTokens(refreshToken);

    if ('invalidToken' in result) {
      request.log.warn('Refresh token invalido, revogado ou expirado');
      return reply.status(401).send({ message: 'Invalid or expired refresh token.' });
    }

    if ('userNotFound' in result) {
      return reply.status(401).send({ message: 'User not found.' });
    }

    const token = await signAccessToken(reply, result.userId, result.email);
    reply.setCookie('refresh_token', result.newRefreshToken, COOKIE_OPTIONS);
    request.log.info({ userId: result.userId }, 'Token renovado com sucesso');

    return reply.status(200).send({ token });
  }

  static async logout(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken = request.cookies['refresh_token'];
    if (refreshToken) {
      await authService.revokeRefreshToken(refreshToken);
    }
    reply.clearCookie('refresh_token', { path: '/auth' });
    return reply.status(204).send();
  }

  static async me(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const userResponse = await authService.getMe(userId);

    if (!userResponse) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    return reply.send(userResponse);
  }

  static async updateMe(
    request: FastifyRequest<{ Body: typeof updateMeSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const data = updateMeSchema.parse(request.body);
    const user = await authService.updateProfile(userId, data.displayName);
    return reply.send(user);
  }

  static async changePassword(
    request: FastifyRequest<{ Body: typeof changePasswordSchema._output }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);
    const result = await authService.changePassword(userId, currentPassword, newPassword);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'User not found.' });
    }

    if ('wrongPassword' in result) {
      return reply.status(400).send({ message: 'Senha atual incorreta.' });
    }

    return reply.status(204).send();
  }

  static async uploadAvatar(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const file = await request.file();

    if (!file) {
      return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
    }

    const buffer = await file.toBuffer();
    const result = await authService.uploadAvatar(userId, file.mimetype, buffer);

    if ('invalidType' in result) {
      return reply.status(400).send({ message: 'Tipo de arquivo nao suportado. Use JPEG, PNG, GIF ou WebP.' });
    }

    if ('tooLarge' in result) {
      return reply.status(400).send({ message: 'Arquivo muito grande. Maximo 2 MB.' });
    }

    return reply.send({ avatarUrl: result.avatarUrl });
  }
}
```

- [ ] **Step 4: Rodar testes do controller para confirmar que passam**

```bash
npm test -- --testPathPattern="auth.controller.test"
```

Esperado: PASS — todos os 6 casos devem passar.

- [ ] **Step 5: Rodar suite completa para checar regressões**

```bash
npm test
```

Esperado: todos os testes passam.

- [ ] **Step 6: Commit**

```bash
git add auth-service/src/modules/auth/auth.schema.ts \
        auth-service/src/modules/auth/auth.routes.ts \
        auth-service/src/modules/auth/auth.controller.ts \
        auth-service/src/modules/auth/auth.controller.test.ts
git commit -m "feat(auth-service): migrar refresh token para cookie HttpOnly"
```

---

## Task 4: auth-service — atualizar testes de integração

**Files:**
- Modify: `auth-service/src/test/integration/helpers/auth.ts`
- Modify: `auth-service/src/test/integration/auth-lifecycle.test.ts`

> **Nota:** Os testes de integração rodam com `npm run test:integration:ci` e necessitam de banco de dados real. Eles usam `app.inject()` que respeita o `Set-Cookie` da resposta.

- [ ] **Step 1: Atualizar helper `auth.ts`**

Substituir o conteúdo de `auth-service/src/test/integration/helpers/auth.ts`:

```ts
import type { FastifyInstance } from 'fastify';

let counter = 0;

export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}+${Date.now()}-${counter}@integration.test`;
}

export type RegisteredUser = {
  userId: string;
  email: string;
  password: string;
  token: string;
  refreshTokenCookie: string; // valor bruto do cookie para uso em headers Cookie
};

export async function registerUser(
  app: FastifyInstance,
  overrides: Partial<{ email: string; password: string }> = {},
): Promise<RegisteredUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? 'senha-integração-123';

  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email,
      password,
      currency: 'BRL',
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: 'v1',
    },
  });

  if (response.statusCode !== 201) {
    throw new Error(`registerUser falhou: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { userId: string; token: string };
  const setCookieHeader = response.headers['set-cookie'];
  const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : (setCookieHeader ?? '');
  const match = cookieStr.match(/refresh_token=([^;]+)/);
  const refreshTokenCookie = match?.[1] ?? '';

  return { userId: body.userId, email, password, token: body.token, refreshTokenCookie };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
```

- [ ] **Step 2: Atualizar `auth-lifecycle.test.ts`**

Atualizar o describe 'Jornada: cadastro e login' e 'Jornada: rotação de refresh token e logout':

Localizar e substituir o bloco de testes:

```ts
describe('Jornada: cadastro e login', () => {
  // ... manter os testes existentes de registro e login, mas atualizar o assertion de tokens:

  it('faz login com sucesso e retorna token — refresh via cookie', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('token');
    expect(res.json()).not.toHaveProperty('refreshToken');
    const cookieHeader = res.headers['set-cookie'] as string | string[];
    const cookieStr = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;
    expect(cookieStr).toContain('refresh_token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('Path=/auth');
  });
});

describe('Jornada: rotação de refresh token e logout', () => {
  it('renova tokens e invalida o refresh token antigo', async () => {
    const user = await registerUser(app);

    const refreshed = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toHaveProperty('token');
    expect(refreshed.json()).not.toHaveProperty('refreshToken');

    const newCookieHeader = refreshed.headers['set-cookie'] as string | string[];
    const newCookieStr = Array.isArray(newCookieHeader) ? newCookieHeader[0] : newCookieHeader;
    const newRefreshMatch = newCookieStr.match(/refresh_token=([^;]+)/);
    const newRefreshToken = newRefreshMatch?.[1] ?? '';
    expect(newRefreshToken).not.toBe(user.refreshTokenCookie);

    const reuseOld = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(reuseOld.statusCode).toBe(401);
  });

  it('logout revoga o refresh token e apaga o cookie', async () => {
    const user = await registerUser(app);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(logout.statusCode).toBe(204);
    const logoutCookie = logout.headers['set-cookie'] as string | string[];
    const logoutCookieStr = Array.isArray(logoutCookie) ? logoutCookie[0] : logoutCookie;
    expect(logoutCookieStr).toMatch(/Max-Age=0|Expires=.*1970/);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('retorna 401 para refresh sem cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/refresh' });
    expect(res.statusCode).toBe(401);
  });
});
```

- [ ] **Step 3: Rodar testes unitários para confirmar nenhuma regressão**

```bash
cd auth-service && npm test
```

Esperado: PASS.

- [ ] **Step 4: Commit**

```bash
git add auth-service/src/test/integration/helpers/auth.ts \
        auth-service/src/test/integration/auth-lifecycle.test.ts
git commit -m "test(auth-service): atualizar integration tests para cookie HttpOnly"
```

---

## Task 5: admin-service — instalar @fastify/cookie, configurar app.ts, migrar schema e controller

**Files:**
- Modify: `admin-service/src/app.ts`
- Modify: `admin-service/src/modules/admin-auth/admin-auth.schema.ts`
- Modify: `admin-service/src/modules/admin-auth/admin-auth.routes.ts`
- Modify: `admin-service/src/modules/admin-auth/admin-auth.controller.ts`
- Create: `admin-service/src/modules/admin-auth/admin-auth.controller.test.ts`

- [ ] **Step 1: Instalar @fastify/cookie no admin-service**

```bash
cd admin-service
npm install @fastify/cookie
```

- [ ] **Step 2: Registrar cookie plugin em `admin-service/src/app.ts`**

Adicionar import após os outros imports de plugin:
```ts
import cookie from '@fastify/cookie';
```

Registrar logo após `app.register(helmet)`:
```ts
app.register(cookie);
```

> O CORS já tem `credentials: true` no admin-service — nenhuma alteração necessária.

- [ ] **Step 3: Criar `admin-auth.controller.test.ts` com testes falhos**

Criar `admin-service/src/modules/admin-auth/admin-auth.controller.test.ts`:

```ts
jest.mock('./admin-auth.service', () => ({
  adminAuthService: {
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    getMe: jest.fn(),
  },
}));

import { adminAuthService } from './admin-auth.service';
import { AdminAuthController } from './admin-auth.controller';

const fakeAdmin = {
  id: 'admin-1',
  email: 'admin@test.com',
  role: 'SUPERADMIN',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date(),
};

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    jwtSign: jest.fn().mockResolvedValue('mock-admin-jwt'),
    setCookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
  };
}

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    cookies: {},
    ip: '127.0.0.1',
    server: { jwt: { verify: jest.fn() } },
    log: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

describe('AdminAuthController.login', () => {
  it('seta cookie admin_refresh_token e retorna accessToken no body', async () => {
    (adminAuthService.login as jest.Mock).mockResolvedValue({
      accessToken: 'mock-admin-jwt',
      refreshToken: 'raw-admin-refresh',
      admin: fakeAdmin,
    });

    const reply = createReply();
    const request = createRequest({ body: { email: 'admin@test.com', password: 'Admin@123' } });

    const controller = new AdminAuthController();
    await controller.login(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'admin_refresh_token',
      'raw-admin-refresh',
      expect.objectContaining({ httpOnly: true, path: '/admin/auth' }),
    );
    expect(reply.status).toHaveBeenCalledWith(200);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('accessToken', 'mock-admin-jwt');
    expect(body).not.toHaveProperty('refreshToken');
    expect(body).toHaveProperty('admin');
  });
});

describe('AdminAuthController.refresh', () => {
  it('lê admin_refresh_token do cookie e retorna novo accessToken', async () => {
    (adminAuthService.refresh as jest.Mock).mockResolvedValue({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });

    const reply = createReply();
    reply.jwtSign = jest.fn().mockResolvedValue('new-access-token');
    const request = createRequest({ cookies: { admin_refresh_token: 'existing-refresh' } });

    const controller = new AdminAuthController();
    await controller.refresh(request as any, reply as any);

    expect(adminAuthService.refresh).toHaveBeenCalledWith(
      'existing-refresh',
      expect.any(Function),
      expect.any(Function),
    );
    expect(reply.setCookie).toHaveBeenCalledWith(
      'admin_refresh_token',
      'new-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/admin/auth' }),
    );
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 401 quando cookie admin_refresh_token ausente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    const controller = new AdminAuthController();
    await controller.refresh(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(adminAuthService.refresh).not.toHaveBeenCalled();
  });
});

describe('AdminAuthController.logout', () => {
  it('revoga token do cookie e apaga o cookie', async () => {
    (adminAuthService.logout as jest.Mock).mockResolvedValue(undefined);

    const reply = createReply();
    const request = createRequest({ cookies: { admin_refresh_token: 'token-to-revoke' } });

    const controller = new AdminAuthController();
    await controller.logout(request as any, reply as any);

    expect(adminAuthService.logout).toHaveBeenCalledWith(
      'token-to-revoke',
      expect.any(Function),
    );
    expect(reply.clearCookie).toHaveBeenCalledWith('admin_refresh_token', { path: '/admin/auth' });
  });
});
```

- [ ] **Step 4: Rodar testes para confirmar falha**

```bash
npm test -- --testPathPattern="admin-auth.controller.test"
```

Esperado: FAIL — controller ainda lê do body.

- [ ] **Step 5: Atualizar `admin-auth.schema.ts`**

```ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha obrigatória'),
});

export const refreshSchema = z.object({});

export const logoutSchema = z.object({});

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  admin: z.object({
    id: z.string(),
    email: z.string(),
    role: z.string(),
  }),
});

export const refreshResponseSchema = z.object({
  accessToken: z.string(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
```

- [ ] **Step 6: Atualizar `admin-auth.routes.ts`**

Remover `body: refreshSchema` e `body: logoutSchema` das rotas de refresh e logout. Substituir o arquivo:

```ts
import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminAuthController } from './admin-auth.controller';
import {
  loginSchema,
  loginResponseSchema,
  refreshResponseSchema,
} from './admin-auth.schema';
import { verifyAdminJWT } from '../../middlewares/verify-admin-jwt';

export async function adminAuthRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Login do administrador',
      description: 'Autentica o admin. Retorna accessToken no body e seta refresh token em cookie HttpOnly.',
      body: loginSchema,
      response: {
        200: loginResponseSchema,
        401: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.login.bind(adminAuthController));

  server.post('/refresh', {
    config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
    schema: {
      tags: ['Auth'],
      summary: 'Renovar token de acesso',
      description: 'Le cookie admin_refresh_token, rotaciona e emite novo accessToken.',
      response: {
        200: refreshResponseSchema,
        401: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.refresh.bind(adminAuthController));

  server.get('/me', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Auth'],
      summary: 'Dados do admin autenticado',
      security: [{ bearerAuth: [] }],
      response: {
        200: z.object({
          id: z.string(),
          email: z.string(),
          role: z.string(),
          isActive: z.boolean(),
          lastLoginAt: z.date().nullable(),
        }),
      },
    },
  }, adminAuthController.getMe.bind(adminAuthController));

  server.post('/logout', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Auth'],
      summary: 'Logout do administrador',
      description: 'Revoga o refresh token do cookie e apaga o cookie.',
      security: [{ bearerAuth: [] }],
      response: {
        200: z.object({ message: z.string() }),
      },
    },
  }, adminAuthController.logout.bind(adminAuthController));
}
```

- [ ] **Step 7: Atualizar `admin-auth.controller.ts`**

```ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { adminAuthService } from './admin-auth.service';
import { LoginInput } from './admin-auth.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/admin/auth',
  maxAge: 7 * 24 * 60 * 60,
};

export class AdminAuthController {
  async login(request: FastifyRequest<{ Body: LoginInput }>, reply: FastifyReply): Promise<void> {
    const { email, password } = request.body;
    const ipAddress = request.ip ?? undefined;

    const result = await adminAuthService.login(
      email,
      password,
      (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
      ipAddress,
    );

    reply.setCookie('admin_refresh_token', result.refreshToken, COOKIE_OPTIONS);
    reply.status(200).send({ accessToken: result.accessToken, admin: result.admin });
  }

  async refresh(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const refreshToken = request.cookies['admin_refresh_token'];
    if (!refreshToken) {
      reply.status(401).send({ message: 'Refresh token não encontrado.' });
      return;
    }

    const result = await adminAuthService.refresh(
      refreshToken,
      (payload, opts) => reply.jwtSign(payload, opts ?? { expiresIn: '8h' }),
      (token) => request.server.jwt.verify(token),
    );

    reply.setCookie('admin_refresh_token', result.refreshToken, COOKIE_OPTIONS);
    reply.status(200).send({ accessToken: result.accessToken });
  }

  async getMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminAuthService.getMe(sub);
    reply.status(200).send(admin);
  }

  async logout(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const refreshToken = request.cookies['admin_refresh_token'];
    if (refreshToken) {
      await adminAuthService.logout(refreshToken, (token) => request.server.jwt.verify(token));
    }
    reply.clearCookie('admin_refresh_token', { path: '/admin/auth' });
    reply.status(200).send({ message: 'Logout realizado' });
  }
}

export const adminAuthController = new AdminAuthController();
```

- [ ] **Step 8: Rodar testes do controller**

```bash
npm test -- --testPathPattern="admin-auth.controller.test"
```

Esperado: PASS.

- [ ] **Step 9: Rodar suite completa**

```bash
npm test
```

Esperado: todos os testes passam.

- [ ] **Step 10: Commit**

```bash
git add admin-service/package.json admin-service/package-lock.json \
        admin-service/src/app.ts \
        admin-service/src/modules/admin-auth/admin-auth.schema.ts \
        admin-service/src/modules/admin-auth/admin-auth.routes.ts \
        admin-service/src/modules/admin-auth/admin-auth.controller.ts \
        admin-service/src/modules/admin-auth/admin-auth.controller.test.ts
git commit -m "feat(admin-service): migrar refresh token para cookie HttpOnly"
```

---

## Task 6: finwise-hub — migrar api.ts e atualizar api.test.ts

**Files:**
- Modify: `finwise-hub/src/lib/api.ts`
- Modify: `finwise-hub/src/test/lib/api.test.ts`

- [ ] **Step 1: Atualizar `src/lib/api.ts`**

Substituir o conteúdo completo do arquivo:

```ts
const API_URL = import.meta.env.VITE_API_URL;

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

let isRefreshing = false;
let refreshQueue: ((token: string | null) => void)[] = [];

export async function tryRefresh(): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const data = await res.json();
    setAccessToken(data.token as string);
    return data.token as string;
  } catch {
    setAccessToken(null);
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, overrideToken?: string): Promise<T> {
  const token = overrideToken ?? accessToken;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (response.status === 204) {
    return {} as T;
  }

  if (response.status === 401) {
    if (isRefreshing) {
      return new Promise<T>((resolve, reject) => {
        refreshQueue.push(async (newToken) => {
          if (!newToken) {
            reject(new Error('Sessão expirada. Faça login novamente.'));
            return;
          }
          try {
            resolve(await request<T>(path, options, newToken));
          } catch (err) {
            reject(err);
          }
        });
      });
    }

    isRefreshing = true;
    const newToken = await tryRefresh();
    isRefreshing = false;

    const queue = refreshQueue;
    refreshQueue = [];
    queue.forEach(cb => cb(newToken));

    if (newToken) {
      return request<T>(path, options, newToken);
    }

    window.dispatchEvent(new Event('auth:logout'));
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Something went wrong');
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'POST', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'DELETE' }),
  upload: async <T>(path: string, file: File): Promise<T> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      body: formData,
      credentials: 'include',
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });

    if (response.status === 401) {
      const newToken = await tryRefresh();
      if (newToken) {
        const retry = await fetch(`${API_URL}${path}`, {
          method: 'POST',
          body: formData,
          credentials: 'include',
          headers: { Authorization: `Bearer ${newToken}` },
        });
        const retryData = await retry.json();
        if (!retry.ok) throw new Error(retryData.message || 'Upload failed');
        return retryData as T;
      }
      window.dispatchEvent(new Event('auth:logout'));
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Upload failed');
    return data as T;
  },
};
```

- [ ] **Step 2: Atualizar `src/test/lib/api.test.ts`**

Substituir o conteúdo completo do arquivo:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let api: typeof import("@/lib/api")["api"];
let setAccessToken: typeof import("@/lib/api")["setAccessToken"];

function mockFetch(status: number, body: unknown, ok?: boolean) {
  return vi.fn().mockResolvedValue({
    status,
    ok: ok ?? (status >= 200 && status < 300),
    json: () => Promise.resolve(body),
  });
}

beforeEach(async () => {
  vi.resetModules();
  ({ api, setAccessToken } = await import("@/lib/api"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api.get", () => {
  it("envia GET com Authorization quando há token em memória", async () => {
    setAccessToken("test-token");
    global.fetch = mockFetch(200, { id: 1 });

    const result = await api.get("/test");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/test"),
      expect.objectContaining({
        method: "GET",
        credentials: "include",
        headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
      })
    );
    expect(result).toEqual({ id: 1 });
  });

  it("envia GET sem Authorization quando não há token", async () => {
    global.fetch = mockFetch(200, { data: "ok" });

    await api.get("/test");

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.headers?.Authorization).toBeUndefined();
    expect(options.credentials).toBe("include");
  });

  it("retorna objeto vazio para 204 No Content", async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 204, ok: true, json: () => Promise.resolve(null) });

    const result = await api.get("/test");
    expect(result).toEqual({});
  });

  it("lança erro com mensagem da API em resposta não-ok", async () => {
    global.fetch = mockFetch(400, { message: "Bad request" }, false);

    await expect(api.get("/test")).rejects.toThrow("Bad request");
  });
});

describe("api.post", () => {
  it("envia POST com body JSON e credentials:include", async () => {
    global.fetch = mockFetch(201, { id: 42 });

    await api.post("/items", { name: "test" });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({ name: "test" }),
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
  });
});

describe("api — 401 token refresh", () => {
  it("faz retry com novo token após refresh bem-sucedido", async () => {
    setAccessToken("old-token");

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token" }),
        });
      }
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ data: "ok" }) });
    });

    const result = await api.get("/protected");
    expect(result).toEqual({ data: "ok" });
  });

  it("refresh envia POST sem body e com credentials:include", async () => {
    setAccessToken("old-token");

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token" }),
        });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    await api.get("/protected").catch(() => {});

    const refreshCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) =>
      String(url).includes("/auth/refresh")
    );
    expect(refreshCall).toBeDefined();
    expect(refreshCall![1]).toMatchObject({ method: "POST", credentials: "include" });
    expect(refreshCall![1].body).toBeUndefined();
  });

  it("dispara auth:logout e lança erro quando refresh falha", async () => {
    setAccessToken("old-token");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    });

    await expect(api.get("/protected")).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("fila requisições concorrentes durante refresh em andamento", async () => {
    setAccessToken("old-token");

    let refreshResolver: ((value: unknown) => void) | null = null;
    const refreshPromise = new Promise((resolve) => {
      refreshResolver = resolve;
    });

    let protectedCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes("/auth/refresh")) return refreshPromise;
      protectedCalls += 1;
      if (protectedCalls <= 2) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.resolve({ data: options?.headers ? "retried" : "ok" }),
      });
    });

    const firstRequest = api.get("/protected");
    await Promise.resolve();
    const secondRequest = api.get("/protected");

    refreshResolver?.({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ token: "new-token" }),
    });

    await expect(firstRequest).resolves.toEqual({ data: "retried" });
    await expect(secondRequest).resolves.toEqual({ data: "retried" });
    expect(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
        String(url).includes("/auth/refresh")
      )
    ).toHaveLength(1);
  });
});

describe("api.upload", () => {
  it("envia FormData POST com credentials:include", async () => {
    setAccessToken("tok");
    global.fetch = mockFetch(200, { parsed: [] });

    const file = new File(["content"], "test.pdf", { type: "application/pdf" });
    await api.upload("/upload", file);

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.method).toBe("POST");
    expect(options.credentials).toBe("include");
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.headers?.Authorization).toBe("Bearer tok");
  });

  it("dispara auth:logout quando upload retorna 401 e refresh falha", async () => {
    setAccessToken("tok");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    });

    const file = new File(["data"], "file.pdf");
    await expect(api.upload("/upload", file)).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    window.removeEventListener("auth:logout", logoutSpy);
  });
});
```

- [ ] **Step 3: Rodar testes**

```bash
cd finwise-hub && npm.cmd run test
```

Esperado: PASS.

- [ ] **Step 4: Commit**

```bash
git add finwise-hub/src/lib/api.ts finwise-hub/src/test/lib/api.test.ts
git commit -m "feat(finwise-hub): migrar api.ts para memory token + cookie credentials"
```

---

## Task 7: finwise-hub — migrar useAuth.tsx e atualizar useAuth.test.tsx

**Files:**
- Modify: `finwise-hub/src/hooks/useAuth.tsx`
- Modify: `finwise-hub/src/test/hooks/useAuth.test.tsx`

- [ ] **Step 1: Atualizar `src/hooks/useAuth.tsx`**

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, setAccessToken, tryRefresh } from "@/lib/api";

export interface User {
  id: string;
  email: string;
  createdAt?: string;
  profile?: {
    displayName?: string;
    avatarUrl?: string;
  };
  currentPlan?: {
    planType: "FREE" | "PRO" | "FAMILY";
    effectivePlanType: "FREE" | "PRO" | "FAMILY";
    planName: string;
    status: "ACTIVE" | "TRIAL" | "PAST_DUE" | "CANCELED" | "INACTIVE";
    features: Array<{
      featureKey: string;
      limit: number | null;
    }>;
    hadTrial: boolean;
    trialEndsAt: string | null;
    daysLeftInTrial: number | null;
    isFamilyMember: boolean;
    familyGroupId: string | null;
    isFamilyOwner: boolean;
  };
}

interface Credentials {
  email: string;
  password: string;
}

interface SignUpInput extends Credentials {
  termsAcceptedAt?: string;
  termsVersion?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (credentials: Credentials) => Promise<void>;
  signUp: (credentials: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser?: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    tryRefresh().then(async (token) => {
      if (token) {
        try {
          const userData = await api.get<User>('/auth/me');
          setUser(userData);
        } catch {
          setAccessToken(null);
        }
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const onLogout = () => {
      setAccessToken(null);
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [queryClient]);

  const signIn = async (credentials: Credentials) => {
    const { token } = await api.post<{ token: string }>('/auth/login', credentials);
    setAccessToken(token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signUp = async (credentials: SignUpInput) => {
    const { token } = await api.post<{ token: string }>('/auth/register', credentials);
    setAccessToken(token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const refreshUser = async () => {
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signOut = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Continua mesmo se a revogação falhar
    }
    setAccessToken(null);
    queryClient.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
```

- [ ] **Step 2: Atualizar `src/test/hooks/useAuth.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { api, setAccessToken, tryRefresh } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  setAccessToken: vi.fn(),
  tryRefresh: vi.fn(),
}));

const mockedTryRefresh = vi.mocked(tryRefresh);
const mockedSetAccessToken = vi.mocked(setAccessToken);

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
  return { wrapper: Wrapper, queryClient };
}

const wrapper = ({ children }: { children: ReactNode }) => {
  const w = makeWrapper().wrapper;
  return w({ children });
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedTryRefresh.mockResolvedValue(null);
});

describe("AuthProvider — estado inicial", () => {
  it("inicia com loading=true antes de tryRefresh resolver", () => {
    mockedTryRefresh.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
  });

  it("finaliza com loading=false e user=null quando tryRefresh retorna null", async () => {
    mockedTryRefresh.mockResolvedValue(null);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("restaura usuário quando tryRefresh retorna token", async () => {
    const mockUser = { id: "1", email: "test@test.com" };
    mockedTryRefresh.mockResolvedValue("valid-token");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(mockUser);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith('/auth/me');
  });

  it("define user=null e limpa token quando /auth/me falha após refresh", async () => {
    mockedTryRefresh.mockResolvedValue("token");
    vi.mocked(api.get).mockRejectedValue(new Error("Unauthorized"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });
});

describe("signIn", () => {
  it("chama setAccessToken e define usuário — sem tocar localStorage", async () => {
    const mockUser = { id: "1", email: "user@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signIn({ email: "user@test.com", password: "secret" });
    });

    expect(mockedSetAccessToken).toHaveBeenCalledWith("tok");
    expect(result.current.user).toEqual(mockUser);
    expect(localStorage.getItem("finwise-token")).toBeNull();
    expect(localStorage.getItem("finwise-refresh-token")).toBeNull();
  });

  it("propaga erro quando credenciais são inválidas", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Invalid credentials"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await expect(
      act(async () => { await result.current.signIn({ email: "x@x.com", password: "wrong" }); })
    ).rejects.toThrow("Invalid credentials");
  });
});

describe("signUp", () => {
  it("chama setAccessToken e define usuário após registro", async () => {
    const mockUser = { id: "2", email: "new@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "tok2" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signUp({ email: "new@test.com", password: "pass" });
    });

    expect(mockedSetAccessToken).toHaveBeenCalledWith("tok2");
    expect(result.current.user).toEqual(mockUser);
  });

  it("encaminha termsAcceptedAt e termsVersion para /auth/register", async () => {
    const mockUser = { id: "3", email: "lgpd@test.com" };
    vi.mocked(api.post).mockResolvedValue({ token: "t" });
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signUp({
        email: "lgpd@test.com",
        password: "secret123",
        termsAcceptedAt: "2026-05-14T10:00:00.000Z",
        termsVersion: "v1",
      });
    });

    expect(vi.mocked(api.post)).toHaveBeenCalledWith(
      "/auth/register",
      expect.objectContaining({ termsAcceptedAt: "2026-05-14T10:00:00.000Z", termsVersion: "v1" })
    );
  });
});

describe("signOut", () => {
  it("chama /auth/logout, limpa token e usuário", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockResolvedValue({});

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/auth/logout", {});
    expect(localStorage.getItem("finwise-token")).toBeNull();
  });

  it("limpa usuário mesmo quando logout endpoint lança erro", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockRejectedValue(new Error("network error"));

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(result.current.user).toBeNull();
  });

  it("limpa o React Query cache no signOut", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);
    vi.mocked(api.post).mockResolvedValue({});

    const { wrapper: w, queryClient } = makeWrapper();
    queryClient.setQueryData(["budgets"], [{ id: "b1" }]);

    const { result } = renderHook(() => useAuth(), { wrapper: w });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    await act(async () => { await result.current.signOut(); });

    expect(queryClient.getQueryData(["budgets"])).toBeUndefined();
  });
});

describe("evento auth:logout", () => {
  it("limpa usuário e token quando evento é disparado", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    act(() => { window.dispatchEvent(new Event("auth:logout")); });

    expect(result.current.user).toBeNull();
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });

  it("limpa React Query cache no auth:logout", async () => {
    const mockUser = { id: "1", email: "u@t.com" };
    mockedTryRefresh.mockResolvedValue("tok");
    vi.mocked(api.get).mockResolvedValue(mockUser);

    const { wrapper: w, queryClient } = makeWrapper();
    queryClient.setQueryData(["transactions"], [{ id: "tx1" }]);

    const { result } = renderHook(() => useAuth(), { wrapper: w });
    await waitFor(() => expect(result.current.user).toEqual(mockUser));

    act(() => { window.dispatchEvent(new Event("auth:logout")); });

    expect(queryClient.getQueryData(["transactions"])).toBeUndefined();
  });
});
```

- [ ] **Step 3: Rodar testes**

```bash
cd finwise-hub && npm.cmd run test -- --reporter=verbose 2>&1 | Select-String "useAuth|api.test"
```

Esperado: PASS para `useAuth.test.tsx` e `api.test.ts`.

- [ ] **Step 4: Rodar suite completa**

```bash
cd finwise-hub && npm.cmd run test
```

Esperado: todos os testes passam.

- [ ] **Step 5: Commit**

```bash
git add finwise-hub/src/hooks/useAuth.tsx finwise-hub/src/test/hooks/useAuth.test.tsx
git commit -m "feat(finwise-hub): migrar useAuth para memory token + cookie refresh"
```

---

## Task 8: admin-hub — migrar api.ts, useAdminAuth.tsx e atualizar testes

**Files:**
- Modify: `admin-hub/src/lib/api.ts`
- Modify: `admin-hub/src/hooks/useAdminAuth.tsx`
- Modify: `admin-hub/src/hooks/useAdminAuth.test.tsx`

- [ ] **Step 1: Atualizar `admin-hub/src/lib/api.ts`**

```ts
const API_URL = import.meta.env.VITE_ADMIN_API_URL ?? 'http://localhost:4001';

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

let isRefreshing = false;
let refreshQueue: ((token: string | null) => void)[] = [];

export async function tryRefresh(): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}/admin/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const data = await res.json();
    setAccessToken(data.accessToken as string);
    return data.accessToken as string;
  } catch {
    setAccessToken(null);
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, overrideToken?: string): Promise<T> {
  const token = overrideToken ?? accessToken;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (response.status === 204) {
    return {} as T;
  }

  if (response.status === 401) {
    if (isRefreshing) {
      return new Promise<T>((resolve, reject) => {
        refreshQueue.push(async (newToken) => {
          if (!newToken) {
            reject(new Error('Sessão expirada. Faça login novamente.'));
            return;
          }
          try {
            resolve(await request<T>(path, options, newToken));
          } catch (err) {
            reject(err);
          }
        });
      });
    }

    isRefreshing = true;
    const newToken = await tryRefresh();
    isRefreshing = false;

    const queue = refreshQueue;
    refreshQueue = [];
    queue.forEach(cb => cb(newToken));

    if (newToken) {
      return request<T>(path, options, newToken);
    }

    window.dispatchEvent(new Event('admin-auth:logout'));
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Algo deu errado');
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'POST', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'DELETE' }),
};
```

- [ ] **Step 2: Atualizar `admin-hub/src/hooks/useAdminAuth.tsx`**

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, setAccessToken, tryRefresh } from "@/lib/api";

export interface AdminUser {
  id: string;
  email: string;
  role: "SUPERADMIN" | "SUPPORT";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refetch: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType>({
  admin: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refetch: async () => {},
});

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    tryRefresh().then(async (token) => {
      if (token) {
        try {
          const adminData = await api.get<AdminUser>('/admin/auth/me');
          setAdmin(adminData);
        } catch {
          setAccessToken(null);
        }
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const onLogout = () => {
      setAccessToken(null);
      queryClient.clear();
      setAdmin(null);
    };
    window.addEventListener('admin-auth:logout', onLogout);
    return () => window.removeEventListener('admin-auth:logout', onLogout);
  }, [queryClient]);

  const login = async (email: string, password: string) => {
    const { accessToken } = await api.post<{ accessToken: string; admin: AdminUser }>(
      '/admin/auth/login',
      { email, password },
    );
    setAccessToken(accessToken);
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const refetch = async () => {
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const logout = async () => {
    try {
      await api.post('/admin/auth/logout', {});
    } catch {
      // Continua mesmo se a revogação falhar
    }
    setAccessToken(null);
    queryClient.clear();
    setAdmin(null);
  };

  return (
    <AdminAuthContext.Provider value={{ admin, loading, login, logout, refetch }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAdminAuth = () => useContext(AdminAuthContext);
```

- [ ] **Step 3: Atualizar `admin-hub/src/hooks/useAdminAuth.test.tsx`**

```tsx
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAccessToken, tryRefresh } from "@/lib/api";
import { createTestQueryClient, superAdmin } from "@/test/test-utils";
import { AdminAuthProvider, useAdminAuth } from "./useAdminAuth";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  setAccessToken: vi.fn(),
  tryRefresh: vi.fn(),
}));

const mockedApi = vi.mocked(api);
const mockedTryRefresh = vi.mocked(tryRefresh);
const mockedSetAccessToken = vi.mocked(setAccessToken);

function AuthConsumer() {
  const { admin, loading, login, logout, refetch } = useAdminAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{admin?.email ?? "none"}</span>
      <button type="button" onClick={() => login("admin@finwise.test", "secret")}>login</button>
      <button type="button" onClick={() => logout()}>logout</button>
      <button type="button" onClick={() => refetch()}>refetch</button>
    </div>
  );
}

function renderAuth() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AdminAuthProvider>
        <AuthConsumer />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe("AdminAuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedTryRefresh.mockResolvedValue(null);
  });

  it("finaliza loading sem fetchs quando tryRefresh retorna null", async () => {
    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("carrega admin quando tryRefresh retorna token", async () => {
    mockedTryRefresh.mockResolvedValue("valid-token");
    mockedApi.get.mockResolvedValueOnce(superAdmin);

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));
    expect(mockedApi.get).toHaveBeenCalledWith("/admin/auth/me");
  });

  it("limpa token quando bootstrap falha após refresh", async () => {
    mockedTryRefresh.mockResolvedValue("token");
    mockedApi.get.mockRejectedValueOnce(new Error("unauthorized"));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(localStorage.getItem("admin-token")).toBeNull();
  });

  it("faz login, chama setAccessToken e carrega admin", async () => {
    mockedApi.post.mockResolvedValueOnce({ accessToken: "access", admin: superAdmin });
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();

    await act(() => screen.getByText("login").click());

    expect(mockedSetAccessToken).toHaveBeenCalledWith("access");
    expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email);
    expect(localStorage.getItem("admin-token")).toBeNull();
    expect(localStorage.getItem("admin-refresh-token")).toBeNull();
  });

  it("faz logout, chama setAccessToken(null) e limpa admin", async () => {
    mockedTryRefresh.mockResolvedValue("tok");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    mockedApi.post.mockRejectedValueOnce(new Error("network"));
    renderAuth();

    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));

    await act(() => screen.getByText("logout").click());

    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/auth/logout", {});
  });

  it("reage ao evento global admin-auth:logout", async () => {
    mockedTryRefresh.mockResolvedValue("tok");
    mockedApi.get.mockResolvedValueOnce(superAdmin);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("email")).toHaveTextContent(superAdmin.email));

    act(() => window.dispatchEvent(new Event("admin-auth:logout")));

    expect(screen.getByTestId("email")).toHaveTextContent("none");
    expect(mockedSetAccessToken).toHaveBeenCalledWith(null);
  });
});
```

- [ ] **Step 4: Rodar testes**

```bash
cd admin-hub && npm.cmd run test
```

Esperado: PASS.

- [ ] **Step 5: Verificar cobertura mínima**

```bash
cd admin-hub && npm.cmd run test:coverage
```

Esperado: `statements` e `lines` ≥ 90%.

- [ ] **Step 6: Verificar cobertura finwise-hub**

```bash
cd finwise-hub && npm.cmd run test:coverage
```

Esperado: `statements` e `lines` ≥ 90%.

- [ ] **Step 7: Commit**

```bash
git add admin-hub/src/lib/api.ts \
        admin-hub/src/hooks/useAdminAuth.tsx \
        admin-hub/src/hooks/useAdminAuth.test.tsx
git commit -m "feat(admin-hub): migrar api.ts e useAdminAuth para memory token + cookie refresh"
```

---

## Verificação final

- [ ] **Confirmar ausência de localStorage para tokens**

```bash
grep -r "localStorage" finwise-hub/src --include="*.ts" --include="*.tsx" | grep -E "finwise-token|finwise-refresh"
grep -r "localStorage" admin-hub/src --include="*.ts" --include="*.tsx" | grep -E "admin-token|admin-refresh"
```

Esperado: nenhum resultado (nenhuma referência restante às chaves de token).

- [ ] **Confirmar que @fastify/cookie está nos backends**

```bash
grep -r "refresh_token\|admin_refresh_token" auth-service/src admin-service/src --include="*.ts" | grep "setCookie\|clearCookie\|request.cookies"
```

Esperado: linhas em `auth.controller.ts` e `admin-auth.controller.ts`.
