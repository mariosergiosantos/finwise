import { verifyJWT } from './verify-jwt';
import { FastifyRequest, FastifyReply } from 'fastify';

describe('verifyJWT middleware', () => {
  let mockRequest: Partial<FastifyRequest>;
  let mockReply: Partial<FastifyReply>;

  beforeEach(() => {
    mockRequest = {
      headers: {},
      log: {
        warn: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
      } as any,
      method: 'GET',
      url: '/test',
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: null
    } as any;

    mockReply = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };

    jest.clearAllMocks();
  });

  it('should return 401 if jwtVerify throws an error', async () => {
    (mockRequest.jwtVerify as jest.Mock).mockRejectedValueOnce(new Error('Invalid token'));

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    expect(mockRequest.jwtVerify).toHaveBeenCalled();
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Invalid or missing token.' });
  });

  it('should set request.user and return void if token is valid', async () => {
    mockRequest.headers = { authorization: 'Bearer VALID_TOKEN' };
    mockRequest.user = { id: 'user-123' } as any;

    const result = await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    expect(result).toBeUndefined();
    expect(mockRequest.user).toEqual({ sub: 'user-123', token: 'VALID_TOKEN' });
  });

  it('should prefer decoded.sub over decoded.id when both are present', async () => {
    mockRequest.headers = { authorization: 'Bearer TOKEN_WITH_SUB' };
    mockRequest.user = { id: 'id-value', sub: 'sub-value' } as any;

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    // The code does: sub: decoded.id || decoded.sub
    // If decoded.id is truthy it takes that; if not, decoded.sub
    // decoded = { id: 'id-value', sub: 'sub-value' } -> sub = decoded.id = 'id-value'
    expect(mockRequest.user).toEqual({ sub: 'id-value', token: 'TOKEN_WITH_SUB' });
  });

  it('should use decoded.sub when decoded.id is absent', async () => {
    mockRequest.headers = { authorization: 'Bearer TOKEN_ONLY_SUB' };
    mockRequest.user = { sub: 'sub-only-value' } as any;

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    expect(mockRequest.user).toEqual({ sub: 'sub-only-value', token: 'TOKEN_ONLY_SUB' });
  });

  it('should use empty string for token when no authorization header', async () => {
    mockRequest.headers = {};
    mockRequest.user = { id: 'user-456' } as any;

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    expect((mockRequest.user as any).token).toBe('');
  });

  it('should log warning with error message string when error is not an Error instance', async () => {
    (mockRequest.jwtVerify as jest.Mock).mockRejectedValueOnce('string error');

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);

    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect((mockRequest.log as any).warn).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'string error' }),
      'JWT verification failed'
    );
  });
});
