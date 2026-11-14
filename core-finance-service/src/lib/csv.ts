/**
 * CSV no formato que o Excel brasileiro abre com duplo clique: separador `;`, quebra de linha CRLF
 * e BOM UTF-8 (sem o BOM os acentos viram lixo). Decimais saem com virgula (ver `formatDecimalPtBr`).
 */
export const CSV_BOM = '﻿';
const SEPARATOR = ';';
const LINE_BREAK = '\r\n';

// Planilhas executam como formula o texto que comeca com estes caracteres (CSV injection): uma
// descricao importada de um extrato como "=HYPERLINK(...)" viraria codigo na maquina de quem abre.
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** Celula de texto: neutraliza formulas e aplica aspas quando o conteudo exige. */
export function csvText(value: string | null | undefined): string {
  const text = value ?? '';
  const safe = FORMULA_TRIGGER.test(text) ? `'${text}` : text;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Numero com virgula decimal e sempre 2 casas (ex.: -1250,5 -> "-1250,50"). Nao e texto: nao leva apostrofo. */
export function formatDecimalPtBr(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function buildCsv(header: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const lines = [header.map(csvText).join(SEPARATOR), ...rows.map((row) => row.join(SEPARATOR))];
  return `${CSV_BOM}${lines.join(LINE_BREAK)}${LINE_BREAK}`;
}
