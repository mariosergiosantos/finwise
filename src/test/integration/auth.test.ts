import { app } from '../../app';

const mockMaybeSingle = jest.fn();
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    maybeSingle: (...args: any[]) => mockMaybeSingle(...args),
  },
  getUserSupabase: jest.fn(),
}));

describe('Integration: Auth', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /auth/login', () => {
    it('should return 400 when invalid email is provided', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'invalid-email',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Validation Error');
      expect(body.errors).toBeDefined();
    });

    it('should return 400 when password is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'test@example.com',
        },
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 when user not found (mocked database)', async () => {
      // Configuramos o mock para retornar vazio, disparando o erro de credenciais inválidas
      mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'notfound@example.com',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Invalid credentials.');
    });
  });
});
