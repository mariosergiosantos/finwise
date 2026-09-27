import { detectImageType } from './file-signature';

describe('detectImageType', () => {
  it('detecta JPEG pela assinatura FF D8 FF', () => {
    const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectImageType(buffer)).toBe('image/jpeg');
  });

  it('detecta PNG pela assinatura completa', () => {
    const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(detectImageType(buffer)).toBe('image/png');
  });

  it('detecta GIF pela assinatura GIF8', () => {
    const buffer = Buffer.from('GIF89a', 'ascii');
    expect(detectImageType(buffer)).toBe('image/gif');
  });

  it('detecta WEBP pela assinatura RIFF....WEBP', () => {
    const buffer = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x00, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP', 'ascii'),
    ]);
    expect(detectImageType(buffer)).toBe('image/webp');
  });

  it('retorna null para HTML disfarcado de imagem', () => {
    const buffer = Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf-8');
    expect(detectImageType(buffer)).toBeNull();
  });

  it('retorna null para buffer vazio ou curto demais', () => {
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
    expect(detectImageType(Buffer.from([0xff]))).toBeNull();
  });
});
