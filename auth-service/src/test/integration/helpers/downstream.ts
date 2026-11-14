import http from 'node:http';

/**
 * Faz o papel de core-finance, wealth, ai e notification (o billing e o WireMock): servidores HTTP
 * de verdade nas portas que o .env.integration aponta, para o auth-service chamar como chamaria os
 * originais. Cada um guarda o que recebeu e pode ser "derrubado" para simular falha.
 */
export type DownstreamCall = { service: string; method: string; path: string; body: unknown };

export type Downstream = {
  calls: DownstreamCall[];
  /** Servicos que respondem 503 ate `recover`. */
  failing: Set<string>;
  stop: () => Promise<void>;
};

const SERVICES: Array<{ name: string; envVar: string }> = [
  { name: 'core-finance-service', envVar: 'CORE_FINANCE_SERVICE_URL' },
  { name: 'wealth-service', envVar: 'WEALTH_SERVICE_URL' },
  { name: 'ai-service', envVar: 'AI_SERVICE_URL' },
  { name: 'notification-service', envVar: 'NOTIFICATION_SERVICE_URL' },
];

export async function startDownstream(): Promise<Downstream> {
  const calls: DownstreamCall[] = [];
  const failing = new Set<string>();

  const servers = await Promise.all(
    SERVICES.map(
      ({ name, envVar }) =>
        new Promise<http.Server>((resolve, reject) => {
          const server = http.createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', (chunk) => chunks.push(chunk));
            request.on('end', () => {
              const raw = Buffer.concat(chunks).toString('utf8');
              const body = raw ? JSON.parse(raw) : null;
              const path = request.url ?? '';
              calls.push({ service: name, method: request.method ?? '', path, body });

              const send = (status: number, payload: unknown) => {
                response.writeHead(status, { 'content-type': 'application/json' });
                response.end(JSON.stringify(payload));
              };

              if (failing.has(name)) return send(503, { message: 'fora do ar' });
              if (!request.headers['x-service-token']) return send(401, { message: 'Unauthorized' });

              const isExport = path.endsWith('/export');
              return send(200, isExport
                ? { service: name, data: { guardadoPor: name } }
                : { service: name, deleted: { registros: 1 } });
            });
          });
          server.on('error', reject);
          server.listen(Number(new URL(process.env[envVar] as string).port), '127.0.0.1', () => resolve(server));
        }),
    ),
  );

  return {
    calls,
    failing,
    stop: () => Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve())))).then(() => undefined),
  };
}
