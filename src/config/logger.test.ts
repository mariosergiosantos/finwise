import { createContextLogger, logDuration } from './logger';

const mockLogger = {
  child: jest.fn().mockReturnThis(),
  info: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
  error: jest.fn(),
} as any;

describe('config/logger', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createContextLogger', () => {
    it('should return a child logger bound to the given name', () => {
      const child = createContextLogger('MyModule', mockLogger);
      expect(mockLogger.child).toHaveBeenCalledWith({ module: 'MyModule' });
      expect(child).toBe(mockLogger);
    });
  });

  describe('logDuration', () => {
    it('should log at info level when duration is 1000ms or less', () => {
      logDuration(mockLogger, 'query', 800);
      expect(mockLogger.info).toHaveBeenCalledWith(
        { operationDuration: 800, operation: 'query' },
        'query completed in 800ms'
      );
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it('should log at warn level when duration exceeds 1000ms', () => {
      logDuration(mockLogger, 'ai-call', 1500);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        { operationDuration: 1500, operation: 'ai-call' },
        'ai-call completed in 1500ms'
      );
      expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('should log at warn level at exactly 1001ms', () => {
      logDuration(mockLogger, 'op', 1001);
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('should log at info level at exactly 1000ms', () => {
      logDuration(mockLogger, 'op', 1000);
      expect(mockLogger.info).toHaveBeenCalled();
    });
  });

  describe('pinoConfig', () => {
    it('should export a pinoConfig object with a level property', () => {
      const { pinoConfig } = require('./logger');
      expect(pinoConfig).toHaveProperty('level');
      expect(typeof pinoConfig.level).toBe('string');
    });

    it('should use warn level in test environment', () => {
      const { pinoConfig } = require('./logger');
      // NODE_ENV=test (set by jest.setup.ts) → not development, not production → warn
      expect(pinoConfig.level).toBe('warn');
    });

    it('should have no transport in test environment', () => {
      const { pinoConfig } = require('./logger');
      expect(pinoConfig.transport).toBeUndefined();
    });

    it('should use info level in production environment', () => {
      jest.resetModules();
      jest.doMock('./env', () => ({ env: { NODE_ENV: 'production' } }));
      const { pinoConfig } = require('./logger');
      expect(pinoConfig.level).toBe('info');
      expect(pinoConfig.transport).toBeUndefined();
      jest.resetModules();
    });

    it('should use debug level and pino-pretty transport in development environment', () => {
      jest.resetModules();
      jest.doMock('./env', () => ({ env: { NODE_ENV: 'development' } }));
      const { pinoConfig } = require('./logger');
      expect(pinoConfig.level).toBe('debug');
      expect(pinoConfig.transport).toBeDefined();
      expect(pinoConfig.transport.target).toBe('pino-pretty');
      jest.resetModules();
    });
  });
});
