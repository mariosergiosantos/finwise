import os from 'os';
import path from 'path';
import { resolveExportDir } from './resolve-export-dir';

describe('resolveExportDir', () => {
  const fallback = path.join(os.tmpdir(), 'finwise-auth-exports');

  it('usa o valor configurado quando ele existe', () => {
    expect(resolveExportDir('/var/exports')).toBe('/var/exports');
  });

  it('cai no diretorio temporario quando a variavel nao esta definida', () => {
    expect(resolveExportDir(undefined)).toBe(fallback);
  });

  // `EXPORT_DIR: ${EXPORT_DIR:-}` no docker-compose produz string vazia (nao undefined)
  // quando a variavel nao esta setada no host. `??` nao pega isso — so `||`/checagem de
  // falsy pega. Sem essa checagem, o job de export faz `fs.mkdirSync('')`, que falha com
  // ENOENT, e a exportacao LGPD ("Exportar meus dados") sempre aparece como "Falhou".
  it('cai no diretorio temporario quando a variavel esta setada como string vazia', () => {
    expect(resolveExportDir('')).toBe(fallback);
  });

  it('cai no diretorio temporario quando a variavel e so espacos em branco', () => {
    expect(resolveExportDir('   ')).toBe(fallback);
  });
});
