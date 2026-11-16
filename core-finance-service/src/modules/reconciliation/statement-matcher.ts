/**
 * Comparacao entre as linhas da fatura (arquivo do banco) e as transacoes ja gravadas no app.
 *
 * Funcao pura: casa 1 a 1 por valor (centavos) + direcao (compra/credito), e depois por data e descricao.
 * Parcela casa por identidade (descricao + n/total), sem olhar a data: o banco informa a data da compra original,
 * enquanto o Open Finance guarda a data da parcela.
 */
import { merchantKey } from '../../lib/merchant-key';
import type { StatementLine } from './statement-types';

export interface AppRow {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  amountCents: number;
  type: 'expense' | 'income';
  source: string;
  installmentNumber: number | null;
  installmentsTotal: number | null;
}

export interface StatementEntry extends StatementLine {
  type: 'expense' | 'income';
  amountCents: number;
}

export interface MatchedPair {
  statement: StatementEntry;
  app: AppRow;
}

export interface MatchResult {
  /** Mesmo valor, data e estabelecimento: conferem. */
  matched: MatchedPair[];
  /** Mesmo valor e data, mas o estabelecimento diverge: o usuario decide. */
  probable: MatchedPair[];
  /** Estao na fatura e nao estao no app. */
  missing: StatementEntry[];
  /** Estao no app e nao estao na fatura. */
  extra: AppRow[];
}

export const DATE_WINDOW_DAYS = 3;
const MIN_SIMILARITY = 0.5;

const MIN_PREFIX_LENGTH = 4;

function tokens(description: string): string[] {
  // O Open Finance cola a parcela no nome ("HOTEL POUSADA AGUA01/04"): tira o sufixo antes de normalizar.
  const withoutInstallment = description.replace(/\s*\d{1,2}\s*\/\s*\d{1,2}\s*$/, '');
  return [...new Set(merchantKey(withoutInstallment).split(' ').filter(Boolean))];
}

/** O banco trunca o nome e cola a cidade ("bookingcom4uppsala" x "bookingcom4"): um e prefixo do outro. */
function sameToken(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.length >= MIN_PREFIX_LENGTH && longer.startsWith(shorter);
}

/** 1 quando um estabelecimento contem o outro (ex.: "samsung no itau" e "samsung no itau sao paulo bra"); senao Jaccard. */
export function descriptionSimilarity(a: string, b: string): number {
  const left = tokens(a);
  const right = tokens(b);
  if (left.length === 0 || right.length === 0) return 0;

  const [smaller, larger] = left.length <= right.length ? [left, right] : [right, left];
  const shared = smaller.filter((token) => larger.some((other) => sameToken(token, other))).length;
  if (shared === smaller.length) return 1;

  return shared / (left.length + right.length - shared);
}

function dayDifference(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

interface Candidate {
  statement: number;
  app: number;
  similarity: number;
  days: number;
}

type InstallmentShape = { installmentNumber: number | null; installmentsTotal: number | null };

function sameInstallment(statement: InstallmentShape, app: InstallmentShape): boolean {
  return (
    statement.installmentNumber !== null &&
    statement.installmentNumber === app.installmentNumber &&
    statement.installmentsTotal === app.installmentsTotal
  );
}

/** Parcelas diferentes do mesmo contrato (mesmo valor) nunca sao o mesmo lancamento. */
function conflictingInstallment(statement: InstallmentShape, app: InstallmentShape): boolean {
  return (
    statement.installmentNumber !== null &&
    app.installmentNumber !== null &&
    (statement.installmentNumber !== app.installmentNumber || statement.installmentsTotal !== app.installmentsTotal)
  );
}

function assign(
  candidates: Candidate[],
  statements: StatementEntry[],
  rows: AppRow[],
  takenStatements: Set<number>,
  takenRows: Set<number>,
): MatchedPair[] {
  const pairs: MatchedPair[] = [];
  for (const candidate of candidates) {
    if (takenStatements.has(candidate.statement) || takenRows.has(candidate.app)) continue;
    takenStatements.add(candidate.statement);
    takenRows.add(candidate.app);
    pairs.push({ statement: statements[candidate.statement], app: rows[candidate.app] });
  }
  return pairs;
}

export function matchStatement(
  statements: StatementEntry[],
  rows: AppRow[],
  windowDays: number = DATE_WINDOW_DAYS,
): MatchResult {
  const byKey = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const key = `${row.type}:${row.amountCents}`;
    byKey.set(key, [...(byKey.get(key) ?? []), index]);
  });

  const candidates: Candidate[] = [];
  statements.forEach((statement, statementIndex) => {
    for (const appIndex of byKey.get(`${statement.type}:${statement.amountCents}`) ?? []) {
      const app = rows[appIndex];
      if (conflictingInstallment(statement, app)) continue;

      const identical = sameInstallment(statement, app);
      const days = dayDifference(statement.date, app.date);
      if (!identical && days > windowDays) continue;

      candidates.push({
        statement: statementIndex,
        app: appIndex,
        similarity: descriptionSimilarity(statement.description, app.description),
        days: identical ? 0 : days,
      });
    }
  });

  const takenStatements = new Set<number>();
  const takenRows = new Set<number>();

  const confident = candidates
    .filter((candidate) => candidate.similarity >= MIN_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity || a.days - b.days || statements[a.statement].line - statements[b.statement].line);
  const matched = assign(confident, statements, rows, takenStatements, takenRows);

  const doubtful = candidates
    .filter((candidate) => !takenStatements.has(candidate.statement) && !takenRows.has(candidate.app))
    .sort((a, b) => a.days - b.days || b.similarity - a.similarity || statements[a.statement].line - statements[b.statement].line);
  const probable = assign(doubtful, statements, rows, takenStatements, takenRows);

  return {
    matched,
    probable,
    missing: statements.filter((_, index) => !takenStatements.has(index)),
    extra: rows.filter((_, index) => !takenRows.has(index)),
  };
}

export interface EntryShape extends InstallmentShape {
  /** YYYY-MM-DD */
  date: string;
  description: string;
  amountCents: number;
  type: 'expense' | 'income';
}

/**
 * Duas linhas (uma do banco, outra gravada antes) sao a mesma compra? Mesmas regras do `matchStatement`, so no
 * caso seguro: valor e direcao iguais, parcela igual (ou data a ate 3 dias) e estabelecimento parecido. Serve ao
 * sync do Open Finance para adotar a linha inserida pela conciliacao em vez de duplicar.
 */
export function isConfidentMatch(a: EntryShape, b: EntryShape, windowDays: number = DATE_WINDOW_DAYS): boolean {
  if (a.type !== b.type || a.amountCents !== b.amountCents) return false;
  if (conflictingInstallment(a, b)) return false;
  if (!sameInstallment(a, b) && dayDifference(a.date, b.date) > windowDays) return false;

  return descriptionSimilarity(a.description, b.description) >= MIN_SIMILARITY;
}
