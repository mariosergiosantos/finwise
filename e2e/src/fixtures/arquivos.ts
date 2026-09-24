export interface Arquivo {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

// Formato aceito por invoice.parser.service.ts: separador ';', data DD/MM/YYYY,
// valor positivo = despesa.
export const CSV_EXTRATO: Arquivo = {
  name: 'extrato-e2e.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('data;descricao;valor\n10/09/2026;Padaria Pao Quente;12,50\n11/09/2026;Posto Shell;150,00\n', 'utf-8'),
};

export const PNG_1X1: Arquivo = {
  name: 'avatar.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
};

export const TEXTO_PLANO: Arquivo = {
  name: 'nao-e-imagem.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('isto nao e uma imagem', 'utf-8'),
};
