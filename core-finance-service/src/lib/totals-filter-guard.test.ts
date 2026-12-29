/**
 * Guarda contra filtro esquecido.
 *
 * Regra: `COUNTED_IN_TOTALS` (`{ excludedFromTotals: false }`, src/lib/account-balance.ts) e o UNICO
 * filtro que tira transferencias, pagamentos de fatura e aplicacoes das somas de receita e despesa.
 * Toda consulta que SOMA receita/despesa precisa dele.
 *
 * Limite da heuristica: e uma varredura de TEXTO, nao AST. Olha o corpo da chamada
 * `.transaction.(aggregate|groupBy|findMany|findFirst|count)(...)` e, se ele le dinheiro (`amount`,
 * `_sum`, `_avg`), exige `COUNTED_IN_TOTALS` ou `excludedFromTotals: false` ali dentro, fora de comentario,
 * alem de `offsetAmount` (o valor que conta e o liquido de estorno, ver lib/net-amount.ts),
 * OU a anotacao `// totals-filter: nao-se-aplica (<motivo>)` nas 3 linhas anteriores. Mencao no select,
 * `excludedFromTotals: true` ou comentario nao contam.
 *
 * O que ela NAO ve (detalhes em totals-filter-scan.ts): SQL cru (`$queryRaw`), `findUnique`, `updateMany`,
 * `deleteMany`, transacoes lidas por `include` de outro model, filtro depois das 25 primeiras linhas da
 * chamada e `where` montado em outro lugar (variavel, funcao): nesses casos ANOTE, nao presuma.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { findUnfilteredTotalsQueries, scanTotalsQueries } from './totals-filter-scan';

const SRC = path.resolve(__dirname, '..');

function listSources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (full === path.join(SRC, 'test')) continue;
      out.push(...listSources(full));
    } else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('guarda do filtro de totais', () => {
  it('detecta soma sem filtro e sem anotacao', () => {
    const src = `const r = await prisma.transaction.aggregate({\n  where: { userId },\n  _sum: { amount: true },\n});`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 1 })]);
  });

  it('aceita soma com COUNTED_IN_TOTALS', () => {
    const src = `const r = await prisma.transaction.aggregate({\n  where: { userId, ...COUNTED_IN_TOTALS },\n  _sum: { amount: true, offsetAmount: true },\n});`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([]);
  });

  it('acusa soma filtrada que nao le offsetAmount (estorno contaria em dobro)', () => {
    const src = `await prisma.transaction.findMany({ where: { userId, ...COUNTED_IN_TOTALS }, select: { amount: true } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 1 })]);
  });

  it('aceita soma com excludedFromTotals explicito', () => {
    const src = `await prisma.transaction.groupBy({ by: ['type'], where: { userId, excludedFromTotals: false }, _sum: { amount: true, offsetAmount: true } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([]);
  });

  it('aceita a anotacao de excecao nas 3 linhas anteriores', () => {
    const src = `// totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo)\nconst r = await prisma.transaction.aggregate({ where: { userId }, _sum: { amount: true } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([]);
  });

  it('ignora consulta que nao le dinheiro', () => {
    const src = `await prisma.transaction.count({ where: { accountId, userId } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([]);
  });

  it('nao confunde o filtro de outra consulta vizinha', () => {
    const src = `await prisma.transaction.count({ where: { userId, ...COUNTED_IN_TOTALS } });\nawait prisma.transaction.findMany({ where: { userId }, select: { amount: true } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 2 })]);
  });

  it('mencionar excludedFromTotals so no select nao conta como filtro', () => {
    const src = `await prisma.transaction.findMany({\n  where: { userId },\n  select: { amount: true, excludedFromTotals: true },\n});`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 1 })]);
  });

  it('excludedFromTotals: true nao conta como filtro', () => {
    const src = `await prisma.transaction.aggregate({ where: { userId, excludedFromTotals: true }, _sum: { amount: true } });`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 1 })]);
  });

  it('filtro citado so num comentario dentro da chamada nao conta', () => {
    const src = [
      'await prisma.transaction.aggregate({',
      '  // falta COUNTED_IN_TOTALS aqui (excludedFromTotals: false)',
      '  where: { userId }, /* ...COUNTED_IN_TOTALS */',
      '  _sum: { amount: true },',
      '});',
    ].join('\n');
    expect(findUnfilteredTotalsQueries(src)).toEqual([expect.objectContaining({ line: 1 })]);
  });

  it('conta as chamadas vistas', () => {
    const src = `await prisma.transaction.count({ where: { userId } });\nawait tx.transaction.findMany({ where: { userId, ...COUNTED_IN_TOTALS }, select: { amount: true, offsetAmount: true } });`;
    expect(scanTotalsQueries(src)).toEqual({ calls: 2, offenders: [] });
  });

  it('toda consulta de soma em src/ usa o filtro ou esta anotada', () => {
    const offenders: string[] = [];
    const files = listSources(SRC);
    let calls = 0;
    for (const file of files) {
      const scan = scanTotalsQueries(readFileSync(file, 'utf8'));
      calls += scan.calls;
      for (const o of scan.offenders) {
        offenders.push(`${path.relative(SRC, file).split(path.sep).join('/')}:${o.line}  ${o.snippet}`);
      }
    }
    // A varredura precisa ter visto o codigo de verdade: um caminho errado passaria sem olhar nada.
    expect(files.length).toBeGreaterThan(50);
    expect(calls).toBeGreaterThan(20);
    if (offenders.length > 0) {
      throw new Error(
        `Consultas em Transaction que leem dinheiro sem filtro de totais:\n${offenders.join('\n')}\n\n` +
          'Duas saidas: (1) a consulta soma receita/despesa para exibir ou analisar: adicione COUNTED_IN_TOTALS ' +
          '(src/lib/account-balance.ts) ao where e some com netAmount (leia offsetAmount no select); (2) e uma excecao legitima (saldo, listagem, sync, exportacao...): ' +
          'anote ate 3 linhas antes com `// totals-filter: nao-se-aplica (<motivo>)`.',
      );
    }
  });
});
