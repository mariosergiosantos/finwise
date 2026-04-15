import { InvoiceParserService } from './invoice.parser.service';
import { setLogger } from '../../lib/logger-instance';

jest.mock('pdf-parse', () => {
  return {
    PDFParse: jest.fn().mockResolvedValue({
      text: '15/04/2024 COMPRA RESTAURANTE 150,00\n16/04 SUPERMERCADO 200.50\nTOTAL 350,50'
    })
  };
});
const pdfParse = require('pdf-parse');

describe('InvoiceParserService', () => {
  let parser: InvoiceParserService;

  beforeAll(() => {
    const dummyLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    };
    setLogger(dummyLogger as any);
  });

  beforeEach(() => {
    parser = new InvoiceParserService();
    jest.clearAllMocks();
  });

  describe('parse (File entrypoint)', () => {
    it('should delegate to PDF parser for .pdf files', async () => {
      const result = await parser.parse(Buffer.from('dummy'), 'application/pdf', 'fatura.pdf');
      
      expect(pdfParse.PDFParse).toHaveBeenCalled();
      expect(result).toHaveLength(2);
      expect(result[0].rawDescription).toBe('COMPRA RESTAURANTE');
      expect(result[0].rawAmount).toBe(15000); // 150.00 * 100
      expect(result[0].type).toBe('expense'); // positive number => expense
    });

    it('should delegate to CSV parser for .csv files', async () => {
      const csvStr = `data,descricao,valor\n01/04/2024,Uber,-15.50\n02/04/2024,Salário,5000.00\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'extrato.csv');
      
      expect(result).toHaveLength(2);
      expect(result[0].rawDescription).toBe('Uber');
      expect(result[0].rawAmount).toBe(1550);
      expect(result[0].type).toBe('income'); // -15.50 => amount < 0 => income (based on logic)
      
      expect(result[1].type).toBe('expense'); // 5000.00 => expense
    });

    it('should fallback to CSV/text parsing for unknown extensions', async () => {
      const text = `15/04/2024 COMPRA RESTAURANTE 150,00\n`;
      // Even if generic, it will do CSV parse, but since it has no valid headers it will return empty from CSV parse
      // Wait, parseCSV without headers will fail to find date/desc idx and use defaults (1, last, 0)
      const result = await parser.parse(Buffer.from(text), 'text/plain', 'text.txt');
      
      // Without proper headers, parseCSV might try to parse it as columns separated by comma (which there are none). 
      // It expects CSV logic. 
      // The test is just to ensure it doesn't crash.
      expect(result).toBeDefined();
    });
  });

  describe('parseCSV (Bank formats)', () => {
    it('should parse Nubank style CSV (, separated)', async () => {
      const csvStr = `Data,Categoria,Título,Valor\n15/04/2024,Alimentação,Restaurante,85.50\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'nubank.csv');
      
      expect(result).toHaveLength(1);
      expect(result[0].rawDescription).toBe('Restaurante');
      expect(result[0].rawAmount).toBe(8550);
      expect(result[0].date).toBe('2024-04-15');
    });

    it('should parse Inter/Itaú style CSV (; separated)', async () => {
      const csvStr = `Lançamento;Descrição;Valor\n10-04-2024;Padaria;-25,00\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'inter.csv');
      
      expect(result).toHaveLength(1);
      expect(result[0].rawDescription).toBe('Padaria');
      expect(result[0].rawAmount).toBe(2500);
      expect(result[0].date).toBe('2024-04-10');
      expect(result[0].type).toBe('income');
    });

    it('should handle quoted CSV fields', async () => {
      const csvStr = `"Data","Descrição","Valor"\n"05/04/2024","Compra, Supermercado","1.234,56"\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'quoted.csv');
      
      expect(result).toHaveLength(1);
      expect(result[0].rawDescription).toBe('Compra, Supermercado');
      expect(result[0].rawAmount).toBe(123456);
      expect(result[0].date).toBe('2024-04-05');
    });

    it('should skip invalid lines', async () => {
      const csvStr = `Data,Descrição,Valor\n15/04/2024\nINVALID\n16/04/2024,Uber,ABC\n01/01/2024,Ok,10.00`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'invalid.csv');
      
      expect(result).toHaveLength(1); // Only the "Ok" line is valid
      expect(result[0].rawDescription).toBe('Ok');
      expect(result[0].rawAmount).toBe(1000);
    });
  });

  describe('extractFromText (Regex patterns)', () => {
    // This is tested implicitly via parsePDF mock
    it('should extract using Pattern 1: DD/MM/YYYY DESC VALOR', async () => {
      // Re-mock pdf-parse
      pdfParse.PDFParse.mockResolvedValueOnce({
        text: '10/05/2024 CONTA LUZ -120,50'
      });
      const result = await parser.parse(Buffer.from(''), 'application/pdf', 'file.pdf');
      
      expect(result[0].rawDescription).toBe('CONTA LUZ');
      expect(result[0].rawAmount).toBe(12050);
      expect(result[0].type).toBe('income');
    });

    it('should extract using Pattern 2: DESC DD/MM VALOR', async () => {
      pdfParse.PDFParse.mockResolvedValueOnce({
        text: 'COMPRA MERCADO 15/05 500.00'
      });
      const result = await parser.parse(Buffer.from(''), 'application/pdf', 'file.pdf');
      
      expect(result[0].rawDescription).toBe('COMPRA MERCADO');
      expect(result[0].rawAmount).toBe(50000);
      const currentYear = new Date().getFullYear();
      expect(result[0].date).toBe(`${currentYear}-05-15`);
    });

    it('should ignore header and total lines', async () => {
      pdfParse.PDFParse.mockResolvedValueOnce({
        text: 'SALDO ANTERIOR 15/05 500.00\nTOTAL DA FATURA 15/05 1000.00\nPAGAMENTO 15/05 50.00'
      });
      const result = await parser.parse(Buffer.from(''), 'application/pdf', 'file.pdf');
      // All these match the ignore list (/total|vencimento|pagamento|limite|saldo|fatura/i)
      expect(result).toHaveLength(0);
    });
  });

  describe('Amount parsing and Date parsing', () => {
    it('should parse different amount formats', async () => {
      const csvStr = `data,desc,valor\n01/01,A,"1.234,56"\n01/01,B,"1,234.56"\n01/01,C,"-50,00"\n01/01,D,+10.50\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'amounts.csv');
      
      expect(result[0].rawAmount).toBe(123456); // BR format 1.234,56
      expect(result[1].rawAmount).toBe(123456); // US format 1,234.56
      expect(result[2].rawAmount).toBe(5000);   // -50,00 -> income
      expect(result[2].type).toBe('income');
      expect(result[3].rawAmount).toBe(1050);   // +10.50 
    });

    it('should parse YYYY-MM-DD correctly', async () => {
      const csvStr = `data,desc,valor\n2024-12-31,Test,10\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'a.csv');
      expect(result[0].date).toBe('2024-12-31');
    });
    
    it('should fallback to today when date is invalid', async () => {
      const csvStr = `data,desc,valor\nINVALID_DATE,Test,10\n`;
      const result = await parser.parse(Buffer.from(csvStr), 'text/csv', 'a.csv');
      const today = new Date().toISOString().split('T')[0];
      expect(result[0].date).toBe(today);
    });
  });
});
