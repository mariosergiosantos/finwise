import os from 'os';
import path from 'path';

/**
 * Resolve o diretorio onde os arquivos de exportacao LGPD sao gravados.
 *
 * `EXPORT_DIR` chega como string vazia (nao `undefined`) quando a variavel nao esta
 * setada no host e o compose usa `${EXPORT_DIR:-}` — `??`/`?.` nao tratam isso como
 * ausente. Sem essa checagem, `fs.mkdirSync('')` falha com ENOENT e o job de export
 * sempre termina como "Falhou".
 */
export function resolveExportDir(configured: string | undefined): string {
  const trimmed = configured?.trim();
  return trimmed ? configured! : path.join(os.tmpdir(), 'finwise-auth-exports');
}
