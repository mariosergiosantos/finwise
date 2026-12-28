/**
 * Varredura de texto (nao AST) que procura consultas Prisma em Transaction que leem dinheiro
 * (`amount`, `_sum`, `_avg`) sem o filtro de totais e sem anotacao. Usada por `totals-filter-guard.test.ts`.
 *
 * Filtro aceito: `COUNTED_IN_TOTALS` ou `excludedFromTotals: false` escrito DENTRO da chamada, fora de
 * comentario. Quem soma tambem precisa ler `offsetAmount` na chamada (valor liquido de estorno, `netAmount`).
 * Mencionar `excludedFromTotals` no select, `excludedFromTotals: true` ou num comentario nao conta.
 *
 * Limites conhecidos (nesses casos ANOTE com `// totals-filter: nao-se-aplica (<motivo>)`, nao presuma):
 * - so ve `.transaction.(aggregate|groupBy|findMany|findFirst|count)(`: SQL cru (`$queryRaw`), `findUnique`,
 *   `updateMany`, `deleteMany` e consultas por outro model (`include` de transacoes) ficam de fora;
 * - o corpo da chamada e cortado em 25 linhas: um filtro depois disso nao e visto (falso positivo);
 * - `where` montado em outro lugar (variavel, funcao, spread de constante com outro nome) nao e visto:
 *   a chamada acusa mesmo que o filtro exista (falso positivo, resolva com a anotacao explicando onde esta);
 * - a anotacao vale nas 3 linhas antes da chamada; parenteses dentro de strings podem encurtar a janela.
 */
export interface TotalsFilterOffender {
  line: number;
  snippet: string;
}

export interface TotalsFilterScan {
  /** Chamadas `.transaction.<metodo>(` vistas no arquivo (com ou sem dinheiro). */
  calls: number;
  offenders: TotalsFilterOffender[];
}

const CALL = /\.transaction\.(aggregate|groupBy|findMany|findFirst|count)\(/g;
const MONEY = /\bamount\b|_sum|_avg/;
const FILTER = /COUNTED_IN_TOTALS|excludedFromTotals\s*:\s*false/;
const NET = /\boffsetAmount\b/;
const ANNOTATION = /\/\/\s*totals-filter:\s*nao-se-aplica\s*\(.+\)/;
const COMMENTS = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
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

export function scanTotalsQueries(source: string): TotalsFilterScan {
  const lines = source.split('\n');
  const offenders: TotalsFilterOffender[] = [];
  let calls = 0;
  for (const match of source.matchAll(CALL)) {
    calls += 1;
    const index = match.index ?? 0;
    const openParen = index + match[0].length - 1;
    const window = callWindow(source, openParen).replace(COMMENTS, '');
    if (!MONEY.test(window) || (FILTER.test(window) && NET.test(window))) continue;
    const line = source.slice(0, index).split('\n').length; // 1-based
    const before = lines.slice(Math.max(0, line - 4), line - 1).join('\n');
    if (ANNOTATION.test(before)) continue;
    offenders.push({ line, snippet: lines[line - 1].trim() });
  }
  return { calls, offenders };
}

export function findUnfilteredTotalsQueries(source: string): TotalsFilterOffender[] {
  return scanTotalsQueries(source).offenders;
}
