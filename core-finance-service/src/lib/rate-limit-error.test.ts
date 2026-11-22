import { rateLimitErrorResponse } from './rate-limit-error';

const build = (ttl: number) => rateLimitErrorResponse({} as never, { ttl } as never);

describe('rateLimitErrorResponse', () => {
  it('responde 429 com mensagem em português e o tempo de espera', () => {
    expect(build(30_000)).toMatchObject({ statusCode: 429, error: 'Too Many Requests', message: expect.stringContaining('30 segundos') });
    expect(build(1_000).message).toContain('1 segundo.');
    expect(build(61_000).message).toContain('2 minutos');
    expect(build(3_600_000).message).toContain('60 minutos');
  });

  it('um minuto exato fala em minuto (singular) e ttl vazio vira 1 segundo', () => {
    expect(build(60_000).message).toContain('1 minuto.');
    expect(build(0).message).toContain('1 segundo.');
  });
});
