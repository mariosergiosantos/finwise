import { setLogger } from './logger-instance';

const mockPdfParse = jest.fn();
jest.mock('pdf-parse', () => mockPdfParse);

import { FileParser } from './file-parser';

describe('FileParser', () => {
  beforeAll(() => {
    const dummyLogger = {
      debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    };
    setLogger(dummyLogger as any);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('extractTextFromBuffer', () => {
    it('should extract text from a PDF buffer', async () => {
      const pdfBuffer = Buffer.from('fake-pdf');
      mockPdfParse.mockResolvedValueOnce({ text: 'Texto do PDF', numpages: 3 });

      const result = await FileParser.extractTextFromBuffer(pdfBuffer, 'extrato.pdf');

      expect(mockPdfParse).toHaveBeenCalledWith(pdfBuffer);
      expect(result).toBe('Texto do PDF');
    });

    it('should extract text from a CSV buffer', async () => {
      const csvContent = 'data,valor\n2024-01-01,100.00';
      const csvBuffer = Buffer.from(csvContent, 'utf-8');

      const result = await FileParser.extractTextFromBuffer(csvBuffer, 'transacoes.csv');

      expect(result).toBe(csvContent);
    });

    it('should extract text from a plain text buffer (default path)', async () => {
      const textContent = 'Texto simples do extrato';
      const textBuffer = Buffer.from(textContent, 'utf-8');

      const result = await FileParser.extractTextFromBuffer(textBuffer, 'extrato.txt');

      expect(result).toBe(textContent);
    });

    it('should throw and log error when PDF parsing fails', async () => {
      const pdfBuffer = Buffer.from('invalid-pdf');
      const parseError = new Error('PDF corrupted');
      mockPdfParse.mockRejectedValueOnce(parseError);

      await expect(
        FileParser.extractTextFromBuffer(pdfBuffer, 'broken.pdf')
      ).rejects.toThrow('PDF corrupted');
    });
  });
});
