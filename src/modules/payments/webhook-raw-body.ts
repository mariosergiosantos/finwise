import type { FastifyInstance } from 'fastify';

/**
 * Substitui o parser de `application/json` para preservar o corpo cru como string — a rota
 * de webhook precisa dele para validar a assinatura HMAC do provider antes de confiar no
 * JSON. Deliberadamente uma função simples, não um plugin registrado via `app.register()`:
 * `addContentTypeParser` só vale no contexto Fastify onde é chamado (encapsulamento de
 * plugins), então isto precisa ser chamado na MESMA closure/contexto onde a rota de webhook
 * é declarada — se fosse um `.register()` separado, o parser ficaria preso no contexto-filho
 * criado por esse `register` e nunca alcançaria a rota do contexto pai.
 */
export function registerRawBodyParser(app: FastifyInstance): void {
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    done(null, body as string);
  });
}
