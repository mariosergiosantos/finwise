import '@fastify/jwt';
import 'fastify';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      sub: string;
      email?: string;
      planType?: string;
    };
    user: {
      sub: string;
      token: string;
      planType?: string;
    };
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    correlationId?: string;
    userId?: string;
    startTime?: number;
    logUserId?: string;
    internalCaller?: string;
  }
}
