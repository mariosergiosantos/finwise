jest.mock('./redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), ttl: jest.fn(), expire: jest.fn(), incr: jest.fn(), del: jest.fn() },
}));

import crypto from 'crypto';
import { redis } from './redis';
import {
  RESET_CODE_MAX_ATTEMPTS,
  RESET_CODE_TTL_SECONDS,
  RESET_RESEND_COOLDOWN_SECONDS,
  RESET_SEND_WINDOW_SECONDS,
  consumeResetCode,
  normalizeEmail,
  reserveResetCodeSend,
  resetCodeKeys,
  storeResetCode,
} from './password-reset-code';

const EMAIL = ' Maria@Test.com ';
const r = redis as unknown as Record<string, jest.Mock>;

function storedFor(code: string, subjectId = 'user-1') {
  const codeHash = crypto.createHash('sha256').update(`${normalizeEmail(EMAIL)}:${code}`).digest('hex');
  return JSON.stringify({ subjectId, codeHash });
}

beforeEach(() => jest.resetAllMocks());

describe('resetCodeKeys', () => {
  it('normaliza o e-mail nas chaves', () => {
    expect(resetCodeKeys.code(EMAIL)).toBe('admin_pwd_reset:maria@test.com');
    expect(resetCodeKeys.cooldown(EMAIL)).toBe('admin_pwd_reset_cooldown:maria@test.com');
    expect(resetCodeKeys.count(EMAIL)).toBe('admin_pwd_reset_count:maria@test.com');
    expect(resetCodeKeys.attempts(EMAIL)).toBe('admin_pwd_reset_attempts:maria@test.com');
  });
});

describe('reserveResetCodeSend', () => {
  it('reserva o primeiro envio: cooldown de 60 s e janela de 1 h', async () => {
    r.get.mockResolvedValue(null);
    r.set.mockResolvedValue('OK');
    r.incr.mockResolvedValue(1);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ ok: true });
    expect(r.set).toHaveBeenCalledWith(resetCodeKeys.cooldown(EMAIL), '1', 'EX', RESET_RESEND_COOLDOWN_SECONDS, 'NX');
    expect(r.expire).toHaveBeenCalledWith(resetCodeKeys.count(EMAIL), RESET_SEND_WINDOW_SECONDS);
  });

  it('nao redefine a janela nos envios seguintes', async () => {
    r.get.mockResolvedValue('2');
    r.set.mockResolvedValue('OK');
    r.incr.mockResolvedValue(3);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ ok: true });
    expect(r.expire).not.toHaveBeenCalled();
  });

  it('recusa com cooldown quando o ultimo envio foi ha menos de 60 s', async () => {
    r.get.mockResolvedValue('1');
    r.set.mockResolvedValue(null);
    r.ttl.mockResolvedValue(37);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ limited: true, reason: 'cooldown', retryAfter: 37 });
    expect(r.incr).not.toHaveBeenCalled();
  });

  it('usa 60 s como retryAfter se o TTL do cooldown nao estiver disponivel', async () => {
    r.get.mockResolvedValue(null);
    r.set.mockResolvedValue(null);
    r.ttl.mockResolvedValue(-2);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ limited: true, reason: 'cooldown', retryAfter: 60 });
  });

  it('recusa o 6o envio na mesma hora', async () => {
    r.get.mockResolvedValue('5');
    r.ttl.mockResolvedValue(1500);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ limited: true, reason: 'hourly_limit', retryAfter: 1500 });
    expect(r.set).not.toHaveBeenCalled();
  });

  it('repara a janela sem TTL ao atingir o limite', async () => {
    r.get.mockResolvedValue('5');
    r.ttl.mockResolvedValue(-1);

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({
      limited: true, reason: 'hourly_limit', retryAfter: RESET_SEND_WINDOW_SECONDS,
    });
    expect(r.expire).toHaveBeenCalledWith(resetCodeKeys.count(EMAIL), RESET_SEND_WINDOW_SECONDS);
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.get.mockRejectedValue(new Error('down'));

    await expect(reserveResetCodeSend(EMAIL)).resolves.toEqual({ unavailable: true });
  });
});

describe('storeResetCode', () => {
  it('grava apenas o hash de um codigo de 6 digitos com TTL de 30 min e zera tentativas', async () => {
    r.set.mockResolvedValue('OK');
    r.del.mockResolvedValue(1);

    const result = await storeResetCode(EMAIL, 'user-1');

    expect(result).toEqual({ code: expect.stringMatching(/^\d{6}$/) });
    const code = (result as { code: string }).code;
    const [key, value, ex, ttl] = r.set.mock.calls[0];
    expect(key).toBe(resetCodeKeys.code(EMAIL));
    expect(value).toBe(storedFor(code));
    expect(value).not.toContain(code);
    expect([ex, ttl]).toEqual(['EX', RESET_CODE_TTL_SECONDS]);
    expect(r.del).toHaveBeenCalledWith(resetCodeKeys.attempts(EMAIL));
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.set.mockRejectedValue(new Error('down'));

    await expect(storeResetCode(EMAIL, 'user-1')).resolves.toEqual({ unavailable: true });
  });
});

describe('consumeResetCode', () => {
  it('retorna invalid quando nao ha codigo (expirado ou nunca pedido)', async () => {
    r.get.mockResolvedValue(null);

    await expect(consumeResetCode(EMAIL, '123456')).resolves.toEqual({ invalid: true });
  });

  it('consome o codigo correto uma unica vez', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.del.mockResolvedValue(1);

    await expect(consumeResetCode(EMAIL, '123456')).resolves.toEqual({ subjectId: 'user-1' });
    expect(r.del).toHaveBeenCalledWith(resetCodeKeys.code(EMAIL));
    expect(r.del).toHaveBeenCalledWith(resetCodeKeys.attempts(EMAIL));
  });

  it('recusa quando outra requisicao consumiu o codigo antes', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.del.mockResolvedValue(0);

    await expect(consumeResetCode(EMAIL, '123456')).resolves.toEqual({ invalid: true });
  });

  it('conta a tentativa errada e define TTL na primeira', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.incr.mockResolvedValue(1);

    await expect(consumeResetCode(EMAIL, '654321')).resolves.toEqual({ invalid: true });
    expect(r.expire).toHaveBeenCalledWith(resetCodeKeys.attempts(EMAIL), RESET_CODE_TTL_SECONDS);
    expect(r.del).not.toHaveBeenCalled();
  });

  it('descarta o codigo ao atingir o maximo de tentativas', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.incr.mockResolvedValue(RESET_CODE_MAX_ATTEMPTS);

    await expect(consumeResetCode(EMAIL, '654321')).resolves.toEqual({ invalid: true });
    expect(r.del).toHaveBeenCalledWith(resetCodeKeys.code(EMAIL), resetCodeKeys.attempts(EMAIL));
  });

  it('trata hash armazenado corrompido como invalido', async () => {
    r.get.mockResolvedValue(JSON.stringify({ subjectId: 'user-1', codeHash: 'abc' }));
    r.incr.mockResolvedValue(2);

    await expect(consumeResetCode(EMAIL, '123456')).resolves.toEqual({ invalid: true });
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.get.mockRejectedValue(new Error('down'));

    await expect(consumeResetCode(EMAIL, '123456')).resolves.toEqual({ unavailable: true });
  });
});
