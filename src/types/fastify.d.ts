import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId?: string;
    userId?: string;
    startTime?: number;
    logUserId?: string;
    internalCaller?: string;
  }
}
