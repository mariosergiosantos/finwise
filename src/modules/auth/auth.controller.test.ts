import { AuthController } from './auth.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
}));

import * as argon2 from 'argon2';

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(),
    single: jest.fn(),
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

      (argon2.hash as jest.Mock).mockResolvedValue('hashed-password');
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null }),
        insert: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { id: 'user-123' },
          error: null,
        }),
      });

      await AuthController.register(mockRequest, mockReply);

      expect(argon2.hash).toHaveBeenCalledWith('password123');
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          token: expect.any(String),
        })
      );
    });

    it('should return 409 when user already exists', async () => {
      mockRequest.body = {
        email: 'existing@example.com',
        password: 'password123',
      };

      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'existing-user' } }),
      });

      await AuthController.register(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User already exists.' });
    });

    it('should throw error when database insertion fails', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
      };

      (argon2.hash as jest.Mock).mockResolvedValue('hashed-password');
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null }),
        insert: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: null,
          error: new Error('Database error'),
        }),
      });

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow('Database error');
    });

    it('should validate email format', async () => {
      mockRequest.body = {
        email: 'invalid-email',
        password: 'password123',
      };

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow();
    });
  });

  describe('login', () => {
    it('should login successfully with valid credentials', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
      };

      const mockUser = {
        id: 'user-123',
        password_hash: 'hashed-password',
      };

      (argon2.verify as jest.Mock).mockResolvedValue(true);
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: mockUser }),
      });

      await AuthController.login(mockRequest, mockReply);

      expect(argon2.verify).toHaveBeenCalledWith('hashed-password', 'password123');
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          token: expect.any(String),
        })
      );
    });

    it('should return 400 when user not found', async () => {
      mockRequest.body = {
        email: 'notfound@example.com',
        password: 'password123',
      };

      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null }),
      });

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
    });

    it('should return 400 when password is invalid', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'wrong-password',
      };

      const mockUser = {
        id: 'user-123',
        password_hash: 'hashed-password',
      };

      (argon2.verify as jest.Mock).mockResolvedValue(false);
      (supabase.from as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: mockUser }),
      });

      await AuthController.login(mockRequest, mockReply);

      expect(argon2.verify).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
    });

    it('should validate email format', async () => {
      mockRequest.body = {
        email: 'invalid-email',
        password: 'password123',
      };

      await expect(AuthController.login(mockRequest, mockReply)).rejects.toThrow();
    });
  });
});
