import { verifyJWT } from './verify-jwt';
import { supabase } from '../lib/supabase';
import { FastifyRequest, FastifyReply } from 'fastify';

jest.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
    },
  },
}));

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
    };

    mockReply = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };

    jest.clearAllMocks();
  });

  it('should return 401 if Authorization header is missing', async () => {
    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Missing or invalid token.' });
  });

  it('should return 401 if Authorization header does not start with Bearer', async () => {
    mockRequest.headers = { authorization: 'Basic asdf' };
    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Missing or invalid token.' });
  });

  it('should return 401 if token is empty', async () => {
    mockRequest.headers = { authorization: 'Bearer ' };
    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Empty token.' });
  });

  it('should return 401 if Supabase returns an error', async () => {
    mockRequest.headers = { authorization: 'Bearer INVALID_TOKEN' };
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'jwt expired', code: 'token_expired' }
    });

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    
    expect(supabase.auth.getUser).toHaveBeenCalledWith('INVALID_TOKEN');
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({
      message: 'Unauthorized. Invalid token.',
      error: 'jwt expired'
    });
  });

  it('should return 401 if Supabase returns no error but user is null', async () => {
    mockRequest.headers = { authorization: 'Bearer VALID_BUT_NO_USER' };
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
      data: { user: null },
      error: null
    });

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. User not found.' });
  });

  it('should set request.user and return void if token is valid', async () => {
    mockRequest.headers = { authorization: 'Bearer VALID_TOKEN' };
    (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
      data: { user: { id: 'user-123' } },
      error: null
    });

    const result = await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    
    expect(result).toBeUndefined(); // fastify middlewares mapped correctly don't return if calling next/proceeding
    expect(mockRequest.user).toEqual({ sub: 'user-123', token: 'VALID_TOKEN' });
  });

  it('should return 401 if an unexpected exception occurs', async () => {
    mockRequest.headers = { authorization: 'Bearer TOKEN' };
    (supabase.auth.getUser as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

    await verifyJWT(mockRequest as FastifyRequest, mockReply as FastifyReply);
    
    expect(mockReply.status).toHaveBeenCalledWith(401);
    expect(mockReply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Request error.' });
  });
});
