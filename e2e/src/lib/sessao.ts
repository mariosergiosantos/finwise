import { APIRequestContext } from '@playwright/test';
import { config } from '../config';
import { Arquivo } from '../fixtures/arquivos';
import { lerJson } from './http';

export interface Sessao {
  request: APIRequestContext;
  email: string;
  senha: string;
  userId: string;
  token: string;
}

function novoEmail(): string {
  const unico = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `e2e+${unico}@${config.emailDomain}`;
}

export async function registrar(request: APIRequestContext): Promise<Sessao> {
  const email = novoEmail();
  const senha = 'SenhaForte!123';
  const corpo = await lerJson<{ userId: string; token: string }>(
    await request.post('/auth/register', {
      data: { email, password: senha, termsAcceptedAt: new Date().toISOString() },
    }),
    201,
  );
  return { request, email, senha, userId: corpo.userId, token: corpo.token };
}

type Parametros = Record<string, string | number | boolean>;

function bearer(s: Sessao) {
  return { Authorization: `Bearer ${s.token}` };
}

export const api = {
  get: (s: Sessao, path: string, params?: Parametros) => s.request.get(path, { headers: bearer(s), params }),
  post: (s: Sessao, path: string, data: unknown = {}) => s.request.post(path, { headers: bearer(s), data }),
  put: (s: Sessao, path: string, data: unknown = {}) => s.request.put(path, { headers: bearer(s), data }),
  delete: (s: Sessao, path: string) => s.request.delete(path, { headers: bearer(s) }),
  upload: (s: Sessao, path: string, arquivo: Arquivo) =>
    s.request.post(path, { headers: bearer(s), multipart: { file: arquivo } }),
};

export async function renovarToken(s: Sessao): Promise<void> {
  const corpo = await lerJson<{ token: string }>(await s.request.post('/auth/refresh'), 200);
  s.token = corpo.token;
}

export async function refreshTokenAtual(s: Sessao): Promise<string | undefined> {
  const estado = await s.request.storageState();
  return estado.cookies.find((cookie) => cookie.name === 'refresh_token')?.value;
}
