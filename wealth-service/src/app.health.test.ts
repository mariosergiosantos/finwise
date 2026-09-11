import { app } from './app';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';

const typedApp = app.withTypeProvider<ZodTypeProvider>();

typedApp.get('/__test-error', async () => {
  throw new Error('boom');
});

typedApp.get('/__test-status-error', async () => {
  const error = new Error('custom request error') as Error & { statusCode?: number };
  error.statusCode = 418;
  throw error;
});

typedApp.post(
  '/__test-validation',
  {
    schema: {
      body: z.object({
        name: z.string(),
      }),
    },
  },
  async () => ({ ok: true }),
);

describe('app health route', () => {
  afterAll(async () => {
    await app.close();
  });

  it('should return service health information', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'wealth-service',
    });
  });

  it('should reject protected routes without JWT', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/investments',
    });

    expect(response.statusCode).toBe(401);
  });

  it('should use the validation error branch', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/__test-validation',
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('Validation Error');
  });

  it('should use the explicit statusCode error branch', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/__test-status-error',
    });

    expect(response.statusCode).toBe(418);
    expect(response.json()).toEqual({ message: 'custom request error' });
  });

  it('should use the internal server error branch', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/__test-error',
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ message: 'Internal Server Error' });
  });
});
