import '@fastify/jwt';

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
    };
  }
}
