/**
 * Guarda contra filtro esquecido.
 *
 * Regra: `COUNTED_IN_TOTALS` (`{ excludedFromTotals: false }`, src/lib/account-balance.ts) e o UNICO
 * filtro que tira transferencias, pagamentos de fatura e aplicacoes das somas de receita e despesa.
 * Toda consulta que SOMA receita/despesa precisa dele.
 *
 * Limite da heuristica: e uma varredura de TEXTO, nao AST. Olha o corpo da chamada
 * `.transaction.(aggregate|groupBy|findMany|findFirst|count)(...)` e, se ele le dinheiro (`amount`,
 * `_sum`, `_avg`), exige `COUNTED_IN_TOTALS`/`excludedFromTotals` ali dentro OU a anotacao
 * `// totals-filter: nao-se-aplica (<motivo>)` nas 3 linhas anteriores. Uma consulta que monta o
 * `where` em outro lugar (variavel, funcao) nao e vista: nesse caso ANOTE, nao presuma.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { findUnfilteredTotalsQueries } from './totals-filter-scan';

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
    const src = `const r = await prisma.transaction.aggregate({\n  where: { userId, ...COUNTED_IN_TOTALS },\n  _sum: { amount: true },\n});`;
    expect(findUnfilteredTotalsQueries(src)).toEqual([]);
  });

  it('aceita soma com excludedFromTotals explicito', () => {
    const src = `await prisma.transaction.groupBy({ by: ['type'], where: { userId, excludedFromTotals: false }, _sum: { amount: true } });`;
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

  it('toda consulta de soma em src/ usa o filtro ou esta anotada', () => {
    const offenders: string[] = [];
    for (const file of listSources(SRC)) {
      for (const o of findUnfilteredTotalsQueries(readFileSync(file, 'utf8'))) {
        offenders.push(`${path.relative(SRC, file).split(path.sep).join('/')}:${o.line}  ${o.snippet}`);
      }
    }
    if (offenders.length > 0) {
      throw new Error(
        `Consultas em Transaction que leem dinheiro sem filtro de totais:\n${offenders.join('\n')}\n\n` +
          'Duas saidas: (1) a consulta soma receita/despesa para exibir ou analisar: adicione COUNTED_IN_TOTALS ' +
          '(src/lib/account-balance.ts) ao where; (2) e uma excecao legitima (saldo, listagem, sync, exportacao...): ' +
          'anote ate 3 linhas antes com `// totals-filter: nao-se-aplica (<motivo>)`.',
      );
    }
  });
});
