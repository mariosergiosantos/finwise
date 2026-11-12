import {
  claimStaleMessages,
  dispatchMessages,
  ensureConsumerGroup,
  readNewMessages,
  type StreamConsumerOptions,
} from './stream-consumer';

describe('stream consumer', () => {
  const redis = { xgroup: jest.fn(), xreadgroup: jest.fn(), xautoclaim: jest.fn() };
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const handler = jest.fn();
  const options: StreamConsumerOptions = {
    redis,
    stream: 'some.stream',
    group: 'some-group',
    consumer: 'consumer-1',
    handler,
    logger,
    claimMinIdleMs: 60_000,
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('ensureConsumerGroup', () => {
    it('creates the group from the start of the stream so earlier requests are consumed', async () => {
      await ensureConsumerGroup(options);

      expect(redis.xgroup).toHaveBeenCalledWith('CREATE', 'some.stream', 'some-group', '0', 'MKSTREAM');
    });

    it('ignores an already existing group', async () => {
      redis.xgroup.mockRejectedValue(new Error('BUSYGROUP Consumer Group name already exists'));

      await ensureConsumerGroup(options);

      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('logs any other creation failure', async () => {
      redis.xgroup.mockRejectedValue(new Error('connection lost'));

      await ensureConsumerGroup(options);

      expect(logger.warn).toHaveBeenCalled();
    });
  });

  describe('claimStaleMessages', () => {
    it('follows the cursor until the pending list is exhausted and skips deleted entries', async () => {
      redis.xautoclaim
        .mockResolvedValueOnce(['5-0', [['1-0', ['a', '1']], null], []])
        .mockResolvedValueOnce(['0-0', [['2-0', ['b', '2']]], []]);

      const claimed = await claimStaleMessages(options);

      expect(claimed).toEqual([
        ['1-0', ['a', '1']],
        ['2-0', ['b', '2']],
      ]);
      expect(redis.xautoclaim).toHaveBeenNthCalledWith(
        1, 'some.stream', 'some-group', 'consumer-1', '60000', '0-0', 'COUNT', '5',
      );
      expect(redis.xautoclaim).toHaveBeenNthCalledWith(
        2, 'some.stream', 'some-group', 'consumer-1', '60000', '5-0', 'COUNT', '5',
      );
    });
  });

  describe('readNewMessages', () => {
    it('returns the new messages of the stream', async () => {
      redis.xreadgroup.mockResolvedValue([['some.stream', [['3-0', ['c', '3']]]]]);

      await expect(readNewMessages({ ...options, batchSize: 10, blockMs: 100 })).resolves.toEqual([
        ['3-0', ['c', '3']],
      ]);
      expect(redis.xreadgroup).toHaveBeenCalledWith(
        'GROUP', 'some-group', 'consumer-1', 'COUNT', '10', 'BLOCK', '100', 'STREAMS', 'some.stream', '>',
      );
    });

    it('returns an empty list when the read times out', async () => {
      redis.xreadgroup.mockResolvedValue(null);

      await expect(readNewMessages(options)).resolves.toEqual([]);
    });
  });

  describe('dispatchMessages', () => {
    it('keeps processing the batch when one message fails', async () => {
      handler.mockRejectedValueOnce(new Error('db down')).mockResolvedValueOnce(undefined);

      await dispatchMessages([['1-0', ['a', '1']], ['2-0', ['b', '2']]], true, options);

      expect(handler).toHaveBeenNthCalledWith(1, '1-0', ['a', '1'], { redelivered: true });
      expect(handler).toHaveBeenNthCalledWith(2, '2-0', ['b', '2'], { redelivered: true });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
