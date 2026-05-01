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
});
