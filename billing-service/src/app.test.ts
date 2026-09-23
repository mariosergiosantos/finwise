import { app } from './app';

// O client (finwise-hub/admin-hub) sempre manda Content-Type: application/json, mesmo em
// requisicoes sem corpo (DELETE, POST de acao sem payload). O parser default do Fastify
// rejeita corpo vazio com 400 antes de chegar em qualquer rota; uma rota de teste basta pra
// provar que a app trata isso como {} em vez de erro. Registrada no escopo do modulo, antes
// de qualquer `app.inject` (que deixa a instancia pronta e trava novas rotas).
app.post('/__test-empty-body', async (request, reply) => {
  reply.send({ receivedBody: request.body });
});

describe('app — corpo vazio em requisicoes sem payload', () => {
  afterAll(async () => {
    await app.close();
  });

  it('trata POST sem corpo com Content-Type: application/json como {}', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/__test-empty-body',
      headers: { 'content-type': 'application/json' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ receivedBody: {} });
  });
});
