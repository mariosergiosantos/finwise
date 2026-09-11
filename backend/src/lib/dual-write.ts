import { env } from '../config/env';

type ServiceName = 'wealth-service' | 'core-finance-service' | 'billing-service' | 'auth-service';

interface DualWriteOptions {
  service: ServiceName;
  baseUrl: string;
  path: string;
  method: 'PUT' | 'POST' | 'DELETE';
  body?: unknown;
}

export async function performDualWrite(options: DualWriteOptions): Promise<void> {
  if (!env.DUAL_WRITE_ENABLED) {
    return;
  }

  const url = new URL(options.path, options.baseUrl);

  try {
    const response = await fetch(url, {
      method: options.method,
      headers: {
        'content-type': 'application/json',
        'x-service-token': env.SERVICE_TOKEN,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(env.DUAL_WRITE_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    console.warn(
      `[dual-write] ${options.service} ${options.method} ${url.toString()} failed: ${err.message}`,
    );

    if (env.DUAL_WRITE_STRICT) {
      throw err;
    }
  }
}
