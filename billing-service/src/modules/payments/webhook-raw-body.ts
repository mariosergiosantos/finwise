import type { FastifyInstance } from 'fastify';

/**
 * Substitui o parser de `application/json` para preservar o corpo cru como string — a rota
 * de webhook precisa dele para validar a assinatura HMAC do provider antes de confiar no
 * JSON. Deliberadamente uma função simples, não um plugin registrado via `app.register()`:
 * `addContentTypeParser` só vale no contexto Fastify onde é chamado (encapsulamento de
 * plugins), então isto precisa ser chamado na MESMA closure/contexto onde a rota de webhook
 * é declarada — se fosse um `.register()` separado, o parser ficaria preso no contexto-filho
 * criado por esse `register` e nunca alcançaria a rota do contexto pai.
 *
 * O `removeContentTypeParser` antes do `add` é necessário porque `app.ts` já registra um
 * parser de `application/json` na raiz (tolerante a corpo vazio, para DELETE/POST sem
 * payload). O Fastify permite um contexto filho sobrescrever o parser herdado do pai só
 * quando o que está em vigor ali ainda é o parser padrão; herdando um já customizado, ele
 * rejeita com "Content type parser already present". `remove` limpa isso só no contexto
 * local (`app` aqui já é o `webhookApp`, o filho isolado da rota de webhook), sem afetar o
 * parser da raiz nem o de nenhuma outra rota.
 */
export function registerRawBodyParser(app: FastifyInstance): void {
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    done(null, body as string);
  });
}
