export type DetectedImageType = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GIF_SIGNATURE = [0x47, 0x49, 0x46, 0x38];

function matchesSignature(buffer: Buffer, signature: number[]): boolean {
  if (buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

/**
 * Detecta o tipo real de imagem a partir dos bytes iniciais do arquivo (magic
 * bytes), ignorando o `Content-Type`/`mimetype` declarado pelo cliente
 * (achado 11 do pentest 2026-09-26 — content-type e falsificavel).
 *
 * Retorna `null` quando o arquivo nao corresponde a nenhuma assinatura
 * conhecida (ex.: HTML/script disfarcado de imagem).
 */
export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (matchesSignature(buffer, JPEG_SIGNATURE)) return 'image/jpeg';
  if (matchesSignature(buffer, PNG_SIGNATURE)) return 'image/png';
  if (matchesSignature(buffer, GIF_SIGNATURE)) return 'image/gif';

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}
