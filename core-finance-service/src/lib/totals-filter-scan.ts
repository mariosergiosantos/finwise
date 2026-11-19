/**
 * Varredura de texto (nao AST) que procura consultas Prisma em Transaction que leem dinheiro
 * (`amount`, `_sum`, `_avg`) sem `COUNTED_IN_TOTALS`/`excludedFromTotals` e sem anotacao.
 * Usada por `totals-filter-guard.test.ts`.
 */
export interface TotalsFilterOffender {
  line: number;
  snippet: string;
}

const CALL = /\.transaction\.(aggregate|groupBy|findMany|findFirst|count)\(/g;
const MONEY = /\bamount\b|_sum|_avg/;
const FILTER = /COUNTED_IN_TOTALS|excludedFromTotals/;
const ANNOTATION = /\/\/\s*totals-filter:\s*nao-se-aplica\s*\(.+\)/;
const MAX_WINDOW_LINES = 25;

/** Texto da chamada: ate o parentese de fechamento correspondente (ou 25 linhas, o que vier primeiro). */
function callWindow(source: string, openParenIndex: number): string {
  let depth = 0;
  let end = source.length;
  for (let i = openParenIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  const text = source.slice(openParenIndex, end);
  return text.split('\n').slice(0, MAX_WINDOW_LINES).join('\n');
}

export function findUnfilteredTotalsQueries(source: string): TotalsFilterOffender[] {
  const lines = source.split('\n');
  const offenders: TotalsFilterOffender[] = [];
  for (const match of source.matchAll(CALL)) {
    const index = match.index ?? 0;
    const openParen = index + match[0].length - 1;
    const window = callWindow(source, openParen);
    if (!MONEY.test(window) || FILTER.test(window)) continue;
    const line = source.slice(0, index).split('\n').length; // 1-based
    const before = lines.slice(Math.max(0, line - 4), line - 1).join('\n');
    if (ANNOTATION.test(before)) continue;
    offenders.push({ line, snippet: lines[line - 1].trim() });
  }
  return offenders;
}
