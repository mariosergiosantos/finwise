const API_URL = import.meta.env.VITE_ADMIN_API_URL ?? 'http://localhost:4001';

let isRefreshing = false;
let refreshQueue: ((token: string | null) => void)[] = [];

async function tryRefresh(): Promise<string | null> {
  const refreshToken = localStorage.getItem('admin-refresh-token');
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_URL}/admin/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    localStorage.setItem('admin-token', data.accessToken);
    localStorage.setItem('admin-refresh-token', data.refreshToken);
    return data.accessToken as string;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, overrideToken?: string): Promise<T> {
  const token = overrideToken ?? localStorage.getItem('admin-token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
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

    localStorage.removeItem('admin-token');
    localStorage.removeItem('admin-refresh-token');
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
