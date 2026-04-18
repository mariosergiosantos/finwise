import { AuthController } from './auth.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
    },
    from: jest.fn().mockReturnThis(),
    insert: jest.fn(),
  },
}));

import { supabase } from '../../lib/supabase';

describe('AuthController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('register', () => {
    it('should register new user successfully', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
        currency: 'BRL',
      };

      (supabase.auth.signUp as jest.Mock).mockResolvedValue({
        data: { 
          user: { id: 'user-123' },
          session: { access_token: 'valid-token' }
        },
        error: null,
      });

      (supabase.from as jest.Mock).mockReturnValue({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      await AuthController.register(mockRequest, mockReply);

      expect(supabase.auth.signUp).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      });
      expect(supabase.from).toHaveBeenCalledWith('users');
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          token: 'valid-token',
        })
      );
    });

    it('should return 400 when Supabase Auth returns error', async () => {
      mockRequest.body = {
        email: 'error@example.com',
        password: 'password123',
      };

      (supabase.auth.signUp as jest.Mock).mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Auth failed', status: 400 },
      });

      await AuthController.register(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Auth failed' });
    });

    it('should throw error when metadata insertion fails', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
      };

      (supabase.auth.signUp as jest.Mock).mockResolvedValue({
        data: { user: { id: 'user-123' }, session: null },
        error: null,
      });

      (supabase.from as jest.Mock).mockReturnValue({
        insert: jest.fn().mockResolvedValue({ error: new Error('Database error') }),
      });

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow('Database error');
    });
  });

  describe('login', () => {
    it('should login successfully with valid credentials', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
      };

      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValue({
        data: {
          user: { id: 'user-123' },
          session: { access_token: 'valid-token', refresh_token: 'refresh-token' }
        },
        error: null,
      });

      await AuthController.login(mockRequest, mockReply);

      expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      });
      expect(mockReply.status).toHaveBeenCalledWith(200);
      expect(mockReply.send).toHaveBeenCalledWith({
        token: 'valid-token',
        refreshToken: 'refresh-token',
      });
    });

    it('should return 400 when credentials are invalid', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'wrong-password',
      };

      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid credentials', status: 400 },
      });

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
    });
  });
});

