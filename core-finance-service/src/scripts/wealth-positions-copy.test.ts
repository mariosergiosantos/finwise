import { parseCopyArgs } from './wealth-positions-copy';

describe('parseCopyArgs', () => {
  it('sem flags: grava de verdade, sem prune e no sentido wealth -> core', () => {
    expect(parseCopyArgs([])).toEqual({ dryRun: false, reverse: false, pruneBefore: undefined });
  });

  it('--dry-run e --reverse ligam as opções', () => {
    expect(parseCopyArgs(['--dry-run', '--reverse'])).toMatchObject({ dryRun: true, reverse: true });
  });

  it('--prune com --freeze-at devolve a data do congelamento', () => {
    expect(parseCopyArgs(['--prune', '--freeze-at=2026-11-18T10:00:00Z']).pruneBefore).toEqual(new Date('2026-11-18T10:00:00Z'));
  });

  it('--prune sem --freeze-at é recusado (apagaria o que o core criou depois do congelamento)', () => {
    expect(() => parseCopyArgs(['--prune'])).toThrow('--freeze-at');
  });

  it('--freeze-at inválido é recusado', () => {
    expect(() => parseCopyArgs(['--prune', '--freeze-at=ontem'])).toThrow('--freeze-at');
  });

  it('--freeze-at sem --prune é recusado (sem efeito, só confunde)', () => {
    expect(() => parseCopyArgs(['--freeze-at=2026-11-18T10:00:00Z'])).toThrow('--prune');
  });

  it('argumento desconhecido é recusado', () => {
    expect(() => parseCopyArgs(['--apagar-tudo'])).toThrow('--apagar-tudo');
  });
});
