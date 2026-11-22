// Barra final removida: em produção a base é a própria origem (`/api` ou `/`), e
// `/` + `/auth/...` viraria `//auth/...` — URL de protocolo relativo para o host "auth".
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

/**
 * Erro de resposta HTTP não-ok. Continua funcionando com o padrão existente de
 * `catch(error: Error)` (herda `message`), mas expõe `status`/`body` para quem precisar
 * tratar um código específico — ex.: 402 de limite de plano ou de checkout obrigatório.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * O auth-service (e outros serviços Fastify) devolvem, para erro de validação
 * Zod, `{ message: 'Validation Error', errors: [...] }` — a mensagem genérica
 * não ajuda o usuário (ex.: política de senha do achado 12 do pentest). Quando
 * o body tem esse formato, usa a mensagem do primeiro item de `errors` no seu
 * lugar; qualquer outro formato de erro mantém `data.message` como estava.
 */
function extractErrorMessage(data: unknown, status?: number, fallback: string = GENERIC_ERROR): string {
  const body = data as { message?: unknown; errors?: unknown } | null | undefined;
  const message = typeof body?.message === "string" ? body.message : undefined;

  if (message === "Validation Error" && Array.isArray(body?.errors) && body.errors.length > 0) {
    const firstError = body.errors[0] as { message?: unknown } | undefined;
    if (typeof firstError?.message === "string" && firstError.message.length > 0) {
      return firstError.message;
    }
  }

  // Os serviços devolvem estes textos genéricos em inglês: a pessoa os via como estão.
  if (message && message in ENGLISH_GENERIC_ERRORS) return ENGLISH_GENERIC_ERRORS[message];
  if (message) return message;
  // Sem corpo útil (ex.: HTML do gateway quando um serviço está fora).
  return status !== undefined && GATEWAY_STATUSES.includes(status) ? UNAVAILABLE_ERROR : fallback;
}

const GENERIC_ERROR = "Algo deu errado. Tente de novo em instantes.";
const UNAVAILABLE_ERROR = "O servidor está indisponível no momento. Tente de novo em instantes.";
const NETWORK_ERROR = "Sem conexão com o servidor. Verifique sua internet e tente de novo.";
const UPLOAD_ERROR = "Não foi possível enviar o arquivo. Tente de novo.";
/** 502, 503 e 504 vêm do gateway quando o serviço está fora: o corpo costuma ser HTML. */
const GATEWAY_STATUSES = [502, 503, 504];
const ENGLISH_GENERIC_ERRORS: Record<string, string> = {
  "Validation Error": "Os dados informados não são válidos. Revise e tente de novo.",
  "Internal Server Error": "Erro interno do servidor. Tente de novo em instantes.",
  "Something went wrong": GENERIC_ERROR,
};

/**
 * Falha de rede (sem internet, servidor fora do ar, CORS). Continua sendo um `TypeError`, como o
 * `fetch` rejeita, porque o chat reconhece a falta de rede por esse tipo; só a mensagem é nossa.
 */
export class NetworkError extends TypeError {
  constructor() {
    super(NETWORK_ERROR);
    this.name = "NetworkError";
  }
}

/** `fetch` que troca o "Failed to fetch" cru pela mensagem em português. */
async function fetchOrNetworkError(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof TypeError) throw new NetworkError();
    throw error;
  }
}

/** O corpo da resposta como JSON, ou `null` quando não é JSON (ex.: página de erro do gateway). */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

let isRefreshing = false;
let refreshQueue: ((token: string | null) => void)[] = [];

/**
 * Refresh em andamento, dividido por todo mundo da aba (requisições, upload,
 * bootstrap do useAuth, StrictMode). O auth-service rotaciona o refresh token
 * com claim único (AUTH-05): dois POST /auth/refresh com o mesmo cookie são
 * desperdício e, fora da janela curta de corrida, contam como reuso.
 */
let refreshInFlight: Promise<string | null> | null = null;

export function tryRefresh(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function refreshAccessToken(): Promise<string | null> {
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

export interface DownloadedFile {
  blob: Blob;
  /** Nome sugerido pelo servidor (`Content-Disposition`), se vier. */
  filename: string | null;
  /** O servidor cortou o arquivo no teto de linhas (`X-Export-Truncated: true`). */
  truncated: boolean;
}

function filenameFromDisposition(header: string | null): string | null {
  const match = header?.match(/filename="?([^";]+)"?/i);
  return match ? match[1] : null;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  overrideToken?: string,
  isRetry = false,
  responseType: 'json' | 'blob' = 'json',
): Promise<T> {
  const token = overrideToken ?? accessToken;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  // Só as rotas /auth lidam com o cookie de refresh (Path=/auth). As demais usam
  // apenas o Authorization header; enviar credentials a elas quebraria o CORS,
  // pois esses serviços não respondem com Access-Control-Allow-Credentials: true.
  const response = await fetchOrNetworkError(`${API_URL}${path}`, {
    ...options,
    credentials: path.startsWith('/auth') ? 'include' : 'same-origin',
    headers,
  });

  if (response.status === 204) {
    return {} as T;
  }

  if (response.status === 401) {
    // Já retentamos uma vez com um token recém-renovado e ainda recebemos 401:
    // não dispare outro refresh (evita loop infinito de refresh→401→refresh).
    if (isRetry) {
      setAccessToken(null);
      window.dispatchEvent(new Event('auth:logout'));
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
            resolve(await request<T>(path, options, newToken, true, responseType));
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
      return request<T>(path, options, newToken, true, responseType);
    }

    window.dispatchEvent(new Event('auth:logout'));
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  // Arquivo (ex.: CSV): o corpo não é JSON, então só o erro é lido como JSON.
  if (responseType === 'blob' && response.ok) {
    const file: DownloadedFile = {
      blob: await response.blob(),
      filename: filenameFromDisposition(response.headers.get('Content-Disposition')),
      truncated: response.headers.get('X-Export-Truncated') === 'true',
    };
    return file as T;
  }

  const data = await readJson(response);

  if (!response.ok) {
    throw new ApiError(extractErrorMessage(data, response.status), response.status, data);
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
  /** GET que devolve um arquivo (CSV etc.) em vez de JSON, com a mesma renovação de token. */
  download: (path: string, options?: RequestInit) =>
    request<DownloadedFile>(path, { ...options, method: 'GET' }, undefined, false, 'blob'),
  upload: async <T>(path: string, file: File, fields: Record<string, string> = {}): Promise<T> => {
    const formData = new FormData();
    for (const [name, value] of Object.entries(fields)) formData.append(name, value);
    formData.append('file', file);

    const response = await fetchOrNetworkError(`${API_URL}${path}`, {
      method: 'POST',
      body: formData,
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });

    if (response.status === 401) {
      const newToken = await tryRefresh();
      if (newToken) {
        const retry = await fetchOrNetworkError(`${API_URL}${path}`, {
          method: 'POST',
          body: formData,
          headers: { Authorization: `Bearer ${newToken}` },
        });
        const retryData = await readJson(retry);
        if (!retry.ok) throw new ApiError(extractErrorMessage(retryData, retry.status, UPLOAD_ERROR), retry.status, retryData);
        return retryData as T;
      }
      window.dispatchEvent(new Event('auth:logout'));
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const data = await readJson(response);
    if (!response.ok) throw new ApiError(extractErrorMessage(data, response.status, UPLOAD_ERROR), response.status, data);
    return data as T;
  },
};
