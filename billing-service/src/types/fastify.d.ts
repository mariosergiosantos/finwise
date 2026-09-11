import 'fastify';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: any, reply: any) => Promise<void>;
  }

  interface FastifyRequest {
    correlationId?: string;
    userId?: string;
    startTime?: number;
    logUserId?: string;
    internalCaller?: string;
  }
}
