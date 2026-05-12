describe('redis module', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  function loadRedisModule(nodeEnv: 'development' | 'test' | 'production', loggerImpl?: { warn: jest.Mock } | 'throw') {
    const mockRedisInstance = {
      on: jest.fn(),
      ping: jest.fn(),
    };
    const mockRedisCtor = jest.fn().mockImplementation(() => mockRedisInstance);
    const mockGetLogger = jest.fn();

    if (loggerImpl === 'throw') {
      mockGetLogger.mockImplementation(() => {
        throw new Error('logger unavailable');
      });
    } else if (loggerImpl) {
      mockGetLogger.mockReturnValue(loggerImpl);
    }

    jest.doMock('ioredis', () => ({
      __esModule: true,
      default: mockRedisCtor,
    }));
    jest.doMock('../config/env', () => ({
      env: {
        REDIS_URL: 'redis://localhost:6379',
        NODE_ENV: nodeEnv,
      },
    }));
    jest.doMock('./logger-instance', () => ({
      getLogger: mockGetLogger,
    }));

    const { redis } = require('./redis');
    const errorHandler = mockRedisInstance.on.mock.calls.find(([eventName]: [string]) => eventName === 'error')?.[1];

    return { redis, mockRedisCtor, mockRedisInstance, mockGetLogger, errorHandler };
  }

  it('should initialize Redis with the configured URL and options', () => {
    const { redis, mockRedisCtor } = loadRedisModule('development');

    expect(redis).toBeDefined();
    expect(mockRedisCtor).toHaveBeenCalledWith('redis://localhost:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
  });

  it('should log Redis connection errors outside the test environment', () => {
    const warn = jest.fn();
    const { errorHandler, mockGetLogger } = loadRedisModule('development', { warn });

    expect(typeof errorHandler).toBe('function');

    errorHandler(new Error('redis offline'));

    expect(mockGetLogger).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith({ error: 'redis offline' }, 'Redis connection error');
  });

  it('should swallow logger initialization failures during error handling', () => {
    const { errorHandler } = loadRedisModule('production', 'throw');

    expect(() => errorHandler(new Error('redis offline'))).not.toThrow();
  });

  it('should skip logging Redis errors in the test environment', () => {
    const { errorHandler, mockGetLogger } = loadRedisModule('test', { warn: jest.fn() });

    errorHandler(new Error('ignored in tests'));

    expect(mockGetLogger).not.toHaveBeenCalled();
  });
});
