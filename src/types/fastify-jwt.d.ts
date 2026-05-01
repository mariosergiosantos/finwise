import '@fastify/jwt';

declare module 'fastify' {
  interface FastifyRequest {
    jwtVerify(): Promise<any>;
  }
  interface FastifyReply {
    jwtSign(payload: any): Promise<string>;
  }
}
