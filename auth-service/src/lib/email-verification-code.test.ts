jest.mock('./redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), ttl: jest.fn(), expire: jest.fn(), incr: jest.fn(), del: jest.fn() },
}));

import crypto from 'crypto';
import { redis } from './redis';
import {
  VERIFY_CODE_MAX_ATTEMPTS,
  VERIFY_CODE_TTL_SECONDS,
  VERIFY_RESEND_COOLDOWN_SECONDS,
  VERIFY_SEND_WINDOW_SECONDS,
  consumeVerifyCode,
  reserveVerifyCodeSend,
  storeVerifyCode,
  verifyCodeKeys,
} from './email-verification-code';

const USER = 'user-1';
const EMAIL = ' Maria@Test.com ';
const r = redis as unknown as Record<string, jest.Mock>;

function storedFor(code: string, email = EMAIL) {
  const codeHash = crypto.createHash('sha256').update(`${USER}:${email.trim().toLowerCase()}:${code}`).digest('hex');
  return JSON.stringify({ email: email.trim().toLowerCase(), codeHash });
}

beforeEach(() => jest.resetAllMocks());

describe('reserveVerifyCodeSend', () => {
  it('reserva o primeiro envio: cooldown de 60 s e janela de 1 h', async () => {
    r.get.mockResolvedValue(null);
    r.set.mockResolvedValue('OK');
    r.incr.mockResolvedValue(1);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ ok: true });
    expect(r.set).toHaveBeenCalledWith(verifyCodeKeys.cooldown(USER), '1', 'EX', VERIFY_RESEND_COOLDOWN_SECONDS, 'NX');
    expect(r.expire).toHaveBeenCalledWith(verifyCodeKeys.count(USER), VERIFY_SEND_WINDOW_SECONDS);
  });

  it('nao redefine a janela nos envios seguintes', async () => {
    r.get.mockResolvedValue('2');
    r.set.mockResolvedValue('OK');
    r.incr.mockResolvedValue(3);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ ok: true });
    expect(r.expire).not.toHaveBeenCalled();
  });

  it('recusa com cooldown quando o ultimo envio foi ha menos de 60 s', async () => {
    r.get.mockResolvedValue('1');
    r.set.mockResolvedValue(null);
    r.ttl.mockResolvedValue(37);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ limited: true, reason: 'cooldown', retryAfter: 37 });
    expect(r.incr).not.toHaveBeenCalled();
  });

  it('usa 60 s como retryAfter se o TTL do cooldown nao estiver disponivel', async () => {
    r.get.mockResolvedValue(null);
    r.set.mockResolvedValue(null);
    r.ttl.mockResolvedValue(-2);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ limited: true, reason: 'cooldown', retryAfter: 60 });
  });

  it('recusa o 6o envio na mesma hora', async () => {
    r.get.mockResolvedValue('5');
    r.ttl.mockResolvedValue(1500);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ limited: true, reason: 'hourly_limit', retryAfter: 1500 });
    expect(r.set).not.toHaveBeenCalled();
  });

  it('repara a janela sem TTL ao atingir o limite', async () => {
    r.get.mockResolvedValue('5');
    r.ttl.mockResolvedValue(-1);

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({
      limited: true, reason: 'hourly_limit', retryAfter: VERIFY_SEND_WINDOW_SECONDS,
    });
    expect(r.expire).toHaveBeenCalledWith(verifyCodeKeys.count(USER), VERIFY_SEND_WINDOW_SECONDS);
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.get.mockRejectedValue(new Error('down'));

    await expect(reserveVerifyCodeSend(USER)).resolves.toEqual({ unavailable: true });
  });
});

describe('storeVerifyCode', () => {
  it('grava apenas o hash de um codigo de 6 digitos com TTL de 30 min e zera tentativas', async () => {
    r.set.mockResolvedValue('OK');
    r.del.mockResolvedValue(1);

    const result = await storeVerifyCode(USER, EMAIL);

    expect(result).toEqual({ code: expect.stringMatching(/^\d{6}$/) });
    const code = (result as { code: string }).code;
    const [key, value, ex, ttl] = r.set.mock.calls[0];
    expect(key).toBe(verifyCodeKeys.code(USER));
    expect(value).toBe(storedFor(code));
    expect(value).not.toContain(code);
    expect([ex, ttl]).toEqual(['EX', VERIFY_CODE_TTL_SECONDS]);
    expect(r.del).toHaveBeenCalledWith(verifyCodeKeys.attempts(USER));
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.set.mockRejectedValue(new Error('down'));

    await expect(storeVerifyCode(USER, EMAIL)).resolves.toEqual({ unavailable: true });
  });
});

describe('consumeVerifyCode', () => {
  it('retorna invalid quando nao ha codigo (expirado ou nunca pedido)', async () => {
    r.get.mockResolvedValue(null);

    await expect(consumeVerifyCode(USER, EMAIL, '123456')).resolves.toEqual({ invalid: true });
  });

  it('consome o codigo correto uma unica vez', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.del.mockResolvedValue(1);

    await expect(consumeVerifyCode(USER, EMAIL, '123456')).resolves.toEqual({ ok: true });
    expect(r.del).toHaveBeenCalledWith(verifyCodeKeys.code(USER));
    expect(r.del).toHaveBeenCalledWith(verifyCodeKeys.attempts(USER));
  });

  it('recusa quando outra requisicao consumiu o codigo antes', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.del.mockResolvedValue(0);

    await expect(consumeVerifyCode(USER, EMAIL, '123456')).resolves.toEqual({ invalid: true });
  });

  it('recusa codigo emitido para outro e-mail (ex.: o e-mail da conta mudou)', async () => {
    r.get.mockResolvedValue(storedFor('123456', 'antigo@test.com'));

    await expect(consumeVerifyCode(USER, 'novo@test.com', '123456')).resolves.toEqual({ invalid: true });
    expect(r.incr).toHaveBeenCalledWith(verifyCodeKeys.attempts(USER));
  });

  it('conta a tentativa errada e define o TTL na primeira', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.incr.mockResolvedValue(1);

    await expect(consumeVerifyCode(USER, EMAIL, '000000')).resolves.toEqual({ invalid: true });
    expect(r.expire).toHaveBeenCalledWith(verifyCodeKeys.attempts(USER), VERIFY_CODE_TTL_SECONDS);
    expect(r.del).not.toHaveBeenCalled();
  });

  it('descarta o codigo apos o maximo de tentativas erradas', async () => {
    r.get.mockResolvedValue(storedFor('123456'));
    r.incr.mockResolvedValue(VERIFY_CODE_MAX_ATTEMPTS);

    await expect(consumeVerifyCode(USER, EMAIL, '000000')).resolves.toEqual({ invalid: true });
    expect(r.del).toHaveBeenCalledWith(verifyCodeKeys.code(USER), verifyCodeKeys.attempts(USER));
  });

  it('e fail-closed quando o Redis falha', async () => {
    r.get.mockRejectedValue(new Error('down'));

    await expect(consumeVerifyCode(USER, EMAIL, '123456')).resolves.toEqual({ unavailable: true });
  });
});
