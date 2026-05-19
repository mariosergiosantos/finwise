const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3333';

let isRefreshing = false;
let refreshQueue: ((token: string | null) => void)[] = [];

async function tryRefresh(): Promise<string | null> {
  const refreshToken = localStorage.getItem('finwise-refresh-token');
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    localStorage.setItem('finwise-token', data.token);
    localStorage.setItem('finwise-refresh-token', data.refreshToken);
    return data.token as string;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, overrideToken?: string): Promise<T> {
  const token = overrideToken ?? localStorage.getItem('finwise-token');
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

    localStorage.removeItem('finwise-token');
    localStorage.removeItem('finwise-refresh-token');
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
    const token = localStorage.getItem('finwise-token');
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      body: formData,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    if (response.status === 401) {
      const newToken = await tryRefresh();
      if (newToken) {
        const retry = await fetch(`${API_URL}${path}`, {
          method: 'POST',
          body: formData,
          headers: { Authorization: `Bearer ${newToken}` },
        });
        const retryData = await retry.json();
        if (!retry.ok) throw new Error(retryData.message || 'Upload failed');
        return retryData as T;
      }
      localStorage.removeItem('finwise-token');
      localStorage.removeItem('finwise-refresh-token');
      window.dispatchEvent(new Event('auth:logout'));
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Upload failed');
    return data as T;
  }
};
