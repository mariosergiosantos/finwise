import {
  computeRetryDelayMs,
  NOTIFICATION_RETRY_ZSET,
  promoteDueRetries,
  scheduleDeliveryRetry,
  type RetryRedis,
} from './delivery-retry';
import { NOTIFICATION_DELIVERY_STREAM } from '../modules/notifications/notifications.service';

const redis = {
  zadd: jest.fn(),
  zrangebyscore: jest.fn(),
  zrem: jest.fn(),
  xadd: jest.fn(),
};
const logger = { warn: jest.fn(), error: jest.fn() };
const asRedis = () => redis as unknown as RetryRedis;

const entry = (notificationId: string) =>
  JSON.stringify({ notificationId, correlationId: `corr-${notificationId}`, retryOf: `1-${notificationId}` });

beforeEach(() => {
  jest.resetAllMocks();
  redis.zadd.mockResolvedValue(1);
  redis.zrem.mockResolvedValue(1);
  redis.xadd.mockResolvedValue('id');
});

describe('computeRetryDelayMs', () => {
  it('dobra a cada tentativa e respeita o teto', () => {
    expect(computeRetryDelayMs(1, 30_000, 900_000)).toBe(30_000);
    expect(computeRetryDelayMs(2, 30_000, 900_000)).toBe(60_000);
    expect(computeRetryDelayMs(3, 30_000, 900_000)).toBe(120_000);
    expect(computeRetryDelayMs(10, 30_000, 900_000)).toBe(900_000);
    expect(computeRetryDelayMs(0, 30_000, 900_000)).toBe(30_000);
  });

  it('usa os padrões do ambiente quando não informado', () => {
    expect(computeRetryDelayMs(1)).toBeGreaterThanOrEqual(0);
  });
});

describe('scheduleDeliveryRetry', () => {
  it('agenda no sorted set com score = agora + atraso', async () => {
    const data = { notificationId: 'n1', correlationId: 'c1', retryOf: '1-0' };

    await scheduleDeliveryRetry(redis, data, 60_000, 1_000_000);

    expect(redis.zadd).toHaveBeenCalledWith(NOTIFICATION_RETRY_ZSET, 1_060_000, JSON.stringify(data));
  });

  it('usa o relógio real quando o instante não é informado', async () => {
    const before = Date.now();
    await scheduleDeliveryRetry(redis, { notificationId: 'n1', correlationId: '', retryOf: '' }, 10);
    expect(redis.zadd.mock.calls[0][1]).toBeGreaterThanOrEqual(before + 10);
  });
});

describe('promoteDueRetries', () => {
  it('só consulta o que já venceu e publica no stream de entrega', async () => {
    redis.zrangebyscore.mockResolvedValue([entry('n1'), entry('n2')]);

    const promoted = await promoteDueRetries(asRedis(), logger, 5_000);

    expect(promoted).toBe(2);
    expect(redis.zrangebyscore).toHaveBeenCalledWith(NOTIFICATION_RETRY_ZSET, '-inf', 5_000, 'LIMIT', 0, 50);
    expect(redis.xadd).toHaveBeenCalledWith(
      NOTIFICATION_DELIVERY_STREAM,
      '*',
      'notificationId',
      'n1',
      'retryOf',
      '1-n1',
      'correlationId',
      'corr-n1',
    );
    expect(redis.xadd).toHaveBeenCalledTimes(2);
  });

  it('nada vencido: não publica nada', async () => {
    redis.zrangebyscore.mockResolvedValue([]);

    expect(await promoteDueRetries(asRedis(), logger)).toBe(0);
    expect(redis.xadd).not.toHaveBeenCalled();
  });

  it('outra instância já removeu a entrada (ZREM = 0): não publica em dobro', async () => {
    redis.zrangebyscore.mockResolvedValue([entry('n1')]);
    redis.zrem.mockResolvedValue(0);

    expect(await promoteDueRetries(asRedis(), logger, 5_000)).toBe(0);
    expect(redis.xadd).not.toHaveBeenCalled();
  });

  it('entrada malformada é descartada com log, sem publicar', async () => {
    redis.zrangebyscore.mockResolvedValue(['nao-json', JSON.stringify({ foo: 1 })]);

    expect(await promoteDueRetries(asRedis(), logger, 5_000)).toBe(0);
    expect(redis.xadd).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it('entrada sem correlationId/retryOf publica com texto vazio', async () => {
    redis.zrangebyscore.mockResolvedValue([JSON.stringify({ notificationId: 'n9' })]);

    await promoteDueRetries(asRedis(), logger, 5_000);

    expect(redis.xadd).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, '*', 'notificationId', 'n9', 'retryOf', '', 'correlationId', '');
  });

  it('XADD falhou: a entrada volta para a fila para a próxima rodada', async () => {
    const member = entry('n1');
    redis.zrangebyscore.mockResolvedValue([member]);
    redis.xadd.mockRejectedValue(new Error('redis down'));

    expect(await promoteDueRetries(asRedis(), logger, 5_000)).toBe(0);

    expect(redis.zadd).toHaveBeenCalledWith(NOTIFICATION_RETRY_ZSET, 10_000, member);
    expect(logger.error).toHaveBeenCalled();
  });
});
