import { encryptSymmetric, decryptSymmetric } from './crypto';

describe('crypto', () => {
  const originalEnv = process.env.ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = '01234567890123456789012345678901';
  });

  afterAll(() => {
    process.env.ENCRYPTION_KEY = originalEnv;
  });

  describe('encryptSymmetric', () => {
    it('should encrypt text and return a Buffer', () => {
      const text = 'Hello, World!';
      const encrypted = encryptSymmetric(text);

      expect(Buffer.isBuffer(encrypted)).toBe(true);
      expect(encrypted.length).toBeGreaterThan(0);
    });

    it('should produce different encrypted output for same input (due to random IV)', () => {
      const text = 'Same text';
      const encrypted1 = encryptSymmetric(text);
      const encrypted2 = encryptSymmetric(text);

      expect(encrypted1.toString('hex')).not.toBe(encrypted2.toString('hex'));
    });

    it('should handle empty strings', () => {
      const encrypted = encryptSymmetric('');
      expect(Buffer.isBuffer(encrypted)).toBe(true);
    });

    it('should handle special characters', () => {
      const text = 'Special chars: !@#$%^&*()_+{}|:<>?';
      const encrypted = encryptSymmetric(text);
      expect(Buffer.isBuffer(encrypted)).toBe(true);
    });

    it('should handle unicode characters', () => {
      const text = 'Unicode: 你好世界 🌍';
      const encrypted = encryptSymmetric(text);
      expect(Buffer.isBuffer(encrypted)).toBe(true);
    });
  });

  describe('decryptSymmetric', () => {
    it('should decrypt encrypted text back to original', () => {
      const originalText = 'Hello, World!';
      const encrypted = encryptSymmetric(originalText);
      const decrypted = decryptSymmetric(encrypted);

      expect(decrypted).toBe(originalText);
    });

    it('should handle empty strings', () => {
      const originalText = '';
      const encrypted = encryptSymmetric(originalText);
      const decrypted = decryptSymmetric(encrypted);

      expect(decrypted).toBe(originalText);
    });

    it('should handle special characters', () => {
      const originalText = 'Special chars: !@#$%^&*()_+{}|:<>?';
      const encrypted = encryptSymmetric(originalText);
      const decrypted = decryptSymmetric(encrypted);

      expect(decrypted).toBe(originalText);
    });

    it('should handle unicode characters', () => {
      const originalText = 'Unicode: 你好世界 🌍';
      const encrypted = encryptSymmetric(originalText);
      const decrypted = decryptSymmetric(encrypted);

      expect(decrypted).toBe(originalText);
    });

    it('should handle long texts', () => {
      const originalText = 'A'.repeat(10000);
      const encrypted = encryptSymmetric(originalText);
      const decrypted = decryptSymmetric(encrypted);

      expect(decrypted).toBe(originalText);
    });

    it('should throw error when decrypting invalid buffer', () => {
      const invalidBuffer = Buffer.from('invalid-encrypted-data');

      expect(() => decryptSymmetric(invalidBuffer)).toThrow();
    });

    it('should throw error when decrypting tampered data', () => {
      const originalText = 'Original text';
      const encrypted = encryptSymmetric(originalText);
      const tampered = Buffer.from(encrypted.toString('hex') + '00', 'hex');

      expect(() => decryptSymmetric(tampered)).toThrow();
    });
  });

  describe('round-trip encryption/decryption', () => {
    it('should preserve data integrity through encrypt/decrypt cycle', () => {
      const testData = [
        'Simple text',
        'Text with numbers 123456789',
        'Text with symbols !@#$%^&*()',
        'Multiline\ntext\nhere',
        'JSON: {"key": "value", "number": 42}',
      ];

      testData.forEach((text) => {
        const encrypted = encryptSymmetric(text);
        const decrypted = decryptSymmetric(encrypted);
        expect(decrypted).toBe(text);
      });
    });
  });
});
