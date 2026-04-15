import { FastifyRequest, FastifyReply } from 'fastify';

export interface MockRequestOptions {
  user?: { sub: string; token: string };
  body?: any;
  params?: any;
  query?: any;
  headers?: Record<string, any>;
  file?: {
    filename: string;
    mimetype: string;
    toBuffer: () => Promise<Buffer>;
  };
}

export interface MockReplyOptions {
  statusCode?: number;
  sentData?: any;
}

export function createMockRequest(options: MockRequestOptions = {}): Partial<FastifyRequest> {
  return {
    user: options.user || { sub: 'test-user-id', token: 'test-token' },
    body: options.body || {},
    params: options.params || {},
    query: options.query || {},
    headers: options.headers || {},
    file: options.file ? jest.fn().mockResolvedValue(options.file) : undefined,
  log: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    child: jest.fn(),
    level: 'info',
    fatal: jest.fn(),
    trace: jest.fn(),
    silent: jest.fn(),
  },
  };
}

export function createMockReply(options: MockReplyOptions = {}): Partial<FastifyReply> {
  const mock = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    jwtSign: jest.fn().mockResolvedValue('mocked-jwt-token'),
  };

  if (options.sentData !== undefined) {
    mock.send.mockReturnValue(mock);
  }

  return mock;
}
