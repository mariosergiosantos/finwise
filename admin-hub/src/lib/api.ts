// Barra final removida: em produção a base é a própria origem (`/`), e
// `/` + `/admin/...` viraria `//admin/...` — URL de protocolo relativo para o host "admin".
const API_URL = (import.meta.env.VITE_ADMIN_API_URL ?? 'http://localhost:4001').replace(/\/+$/, '');

let accessToken: string | null = null;

/**
 * Erro de resposta HTTP nao-ok. Herda `message` (o `catch (err: Error)` existente
 * continua funcionando) e expoe `status`/`body` para quem precisa tratar um codigo
 * especifico — ex.: 429 dos limites de envio do codigo de recuperacao de senha.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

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

// Nessas rotas o 401 e a resposta da propria operacao (senha errada, codigo invalido), nao sessao expirada:
// nao passam pelo fluxo de refresh (ADM-07).
const NO_REFRESH_PATHS = ['/admin/auth/login', '/admin/auth/forgot-password', '/admin/auth/reset-password'];

async function request<T>(
  path: string,
  options: RequestInit = {},
  overrideToken?: string,
  isRetry = false,
): Promise<T> {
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

  if (response.status === 401 && !NO_REFRESH_PATHS.includes(path)) {
    // Ja retentamos com um token recem-renovado e o 401 voltou: nao renova de novo (evita loop).
    if (isRetry) {
      window.dispatchEvent(new Event('admin-auth:logout'));
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    if (isRefreshing) {
      return new Promise<T>((resolve, reject) => {
        refreshQueue.push(async (newToken) => {
          if (!newToken) {
            reject(new Error('Sessão expirada. Faça login novamente.'));
            return;
          }
          try {
            resolve(await request<T>(path, options, newToken, true));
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
      return request<T>(path, options, newToken, true);
    }

    window.dispatchEvent(new Event('admin-auth:logout'));
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  // Um proxy ou balanceador pode devolver HTML; nao deixa o erro de parse ("Unexpected token <") chegar a tela.
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }

  if (!response.ok) {
    const message = (data as { message?: string } | undefined)?.message;
    throw new ApiError(message || 'Algo deu errado', response.status, data ?? {});
  }

  if (data === undefined) {
    throw new Error('Resposta inesperada do servidor');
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
