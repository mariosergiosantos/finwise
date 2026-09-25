export const INVALID_AI_RESPONSE_MESSAGE = 'A IA devolveu uma resposta inválida. Tente novamente.';

/**
 * A IA respondeu fora do contrato: sem array JSON, com JSON malformado ou sem
 * nenhum item válido. `statusCode` 502 faz o error handler global de app.ts
 * responder Bad Gateway nas rotas internas; a rota pública traduz no controller.
 * `reason` fica só no log; nunca inclui o texto bruto da IA.
 */
export class InvalidAiResponseError extends Error {
  readonly statusCode = 502;

  constructor(readonly reason: string) {
    super(INVALID_AI_RESPONSE_MESSAGE);
    this.name = 'InvalidAiResponseError';
  }
}
