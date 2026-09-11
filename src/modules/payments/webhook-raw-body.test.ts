import Fastify from 'fastify';
import { registerRawBodyParser } from './webhook-raw-body';

describe('registerRawBodyParser', () => {
  it('exposes the raw request body as a string instead of parsing it as JSON', async () => {
    const app = Fastify();
    registerRawBodyParser(app);
    app.post('/echo', async (request) => ({ bodyType: typeof request.body, body: request.body }));

    const response = await app.inject({
      method: 'POST',
      url: '/echo',
      payload: '{"hello":"world"}',
      headers: { 'content-type': 'application/json' },
    });

    expect(response.json()).toEqual({ bodyType: 'string', body: '{"hello":"world"}' });

    await app.close();
  });

  it('does not affect a sibling Fastify context that never called it (Fastify plugin encapsulation)', async () => {
    const app = Fastify();
    await app.register(async (webhookScope) => {
      registerRawBodyParser(webhookScope);
      webhookScope.post('/webhooks/echo', async (request) => ({ bodyType: typeof request.body }));
    });
    app.post('/normal', async (request) => ({ bodyType: typeof request.body, body: request.body }));

    const response = await app.inject({
      method: 'POST',
      url: '/normal',
      payload: { hello: 'world' },
    });

    expect(response.json()).toEqual({ bodyType: 'object', body: { hello: 'world' } });

    await app.close();
  });
});
