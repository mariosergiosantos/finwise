import { currentPeriod, FIRST_SELECTABLE_YEAR, isBeforePeriod, isSamePeriod, lastSelectablePeriod, type MonthPeriod } from "@/lib/period";

/**
 * Os filtros de Transações que vivem na URL (`/transactions?categoria=…&mes=2026-10`). Assim um
 * link de outra tela (Análise, Insights, Painel) já abre a lista filtrada, e a pessoa pode
 * compartilhar ou favoritar a visão. Só entra na URL o que foge do padrão.
 */
export type TransactionTypeFilter = "all" | "income" | "expense";

export interface TransactionFilters {
  search: string;
  /** `all` ou o id da categoria. */
  category: string;
  subCategory: string;
  account: string;
  type: TransactionTypeFilter;
  /** Fila "A revisar": sugestões da IA com baixa confiança, do período e dos demais filtros em vigor. */
  onlyReview: boolean;
  /** Mostrar também as transações fora dos totais; padrão: sim. */
  showExcluded: boolean;
}

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = {
  search: "",
  category: "all",
  subCategory: "all",
  account: "all",
  type: "all",
  onlyReview: false,
  showExcluded: true,
};

/** Campos pelos quais a lista pode ser ordenada (mesmos nomes da API). */
export type TransactionSortField = "date" | "amount" | "description" | "category" | "account";
export type SortDirection = "asc" | "desc";

export interface TransactionSort {
  field: TransactionSortField;
  direction: SortDirection;
}

/** A ordem de sempre: data, da mais recente. */
export const DEFAULT_TRANSACTION_SORT: TransactionSort = { field: "date", direction: "desc" };

/** Data e valor abrem pelo maior/mais recente; texto, de A a Z. */
const DEFAULT_DIRECTION: Record<TransactionSortField, SortDirection> = {
  date: "desc",
  amount: "desc",
  description: "asc",
  category: "asc",
  account: "asc",
};

const SORT_FROM_URL: Record<string, TransactionSortField> = {
  data: "date",
  valor: "amount",
  descricao: "description",
  categoria: "category",
  conta: "account",
};
const SORT_TO_URL: Record<TransactionSortField, string> = {
  date: "data",
  amount: "valor",
  description: "descricao",
  category: "categoria",
  account: "conta",
};

export function isDefaultSort(sort: TransactionSort): boolean {
  return sort.field === DEFAULT_TRANSACTION_SORT.field && sort.direction === DEFAULT_TRANSACTION_SORT.direction;
}

/** Clique no cabeçalho: campo novo abre pela direção padrão dele; o mesmo campo inverte. */
export function nextSort(current: TransactionSort, field: TransactionSortField): TransactionSort {
  if (current.field === field) return { field, direction: current.direction === "asc" ? "desc" : "asc" };
  return { field, direction: DEFAULT_DIRECTION[field] };
}

function parseSort(params: URLSearchParams): TransactionSort {
  const field = SORT_FROM_URL[params.get("ordenar") ?? ""];
  if (!field) return DEFAULT_TRANSACTION_SORT;
  const direction = params.get("ordem");
  return { field, direction: direction === "asc" || direction === "desc" ? direction : DEFAULT_DIRECTION[field] };
}

export interface ParsedTransactionUrl {
  filters: TransactionFilters;
  /** `ordenar` + `ordem`: o campo e a direção da tabela; sem eles, data da mais recente. */
  sort: TransactionSort;
  /** Só vêm preenchidos quando a URL traz um período válido (`mes` ou `ano`). */
  month: number | undefined;
  year: number | undefined;
  /** `ano=AAAA`: a lista inteira do ano, não de um mês. */
  wholeYear: boolean;
  /** `ate=AAAA-MM`: fim de um período de vários meses que começa em `mes`. Só vem com `mes` válido. */
  endMonth: number | undefined;
  endYear: number | undefined;
}

const TYPE_FROM_URL: Record<string, TransactionTypeFilter> = { receita: "income", despesa: "expense" };
const TYPE_TO_URL: Record<Exclude<TransactionTypeFilter, "all">, string> = { income: "receita", expense: "despesa" };

/** Um ano que o seletor oferece: do primeiro ano do produto até o do último mês permitido (parcelas futuras). */
function validYear(year: number, now: Date): boolean {
  return Number.isInteger(year) && year >= FIRST_SELECTABLE_YEAR && year <= lastSelectablePeriod(now).year;
}

export function parseTransactionFilters(params: URLSearchParams, now: Date = new Date()): ParsedTransactionUrl {
  const filters: TransactionFilters = {
    search: params.get("busca") ?? "",
    category: params.get("categoria") || "all",
    subCategory: params.get("subcategoria") || "all",
    account: params.get("conta") || "all",
    type: TYPE_FROM_URL[params.get("tipo") ?? ""] ?? "all",
    onlyReview: params.get("revisar") === "1",
    showExcluded: params.get("sem_excluidas") !== "1",
  };

  const none = { filters, sort: parseSort(params), month: undefined, year: undefined, wholeYear: false, endMonth: undefined, endYear: undefined };

  const wholeYearParam = params.get("ano");
  if (wholeYearParam !== null) {
    const year = /^\d{4}$/.test(wholeYearParam) ? Number(wholeYearParam) : NaN;
    return validYear(year, now) ? { ...none, year, wholeYear: true } : none;
  }

  const start = parseMonthParam(params.get("mes"), now);
  if (!start) return none;
  // O fim só vale depois do início; igual ao início é um mês só, e um valor ruim não derruba o `mes`.
  const end = parseMonthParam(params.get("ate"), now);
  const range = end && isBeforePeriod(start, end) ? { endMonth: end.month, endYear: end.year } : {};
  return { ...none, month: start.month, year: start.year, ...range };
}

/** `AAAA-MM` de um mês que o seletor oferece (não passa de `lastSelectablePeriod`); senão, nada. */
function parseMonthParam(value: string | null, now: Date): MonthPeriod | undefined {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const beyondLimit = isBeforePeriod(lastSelectablePeriod(now), { month, year });
  if (month < 1 || month > 12 || !validYear(year, now) || beyondLimit) return undefined;
  return { month, year };
}

const periodParam = ({ month, year }: MonthPeriod) => `${year}-${String(month).padStart(2, "0")}`;

export function buildTransactionParams(
  filters: TransactionFilters,
  period: MonthPeriod,
  wholeYear: boolean,
  now: Date = new Date(),
  /** Fim de um período de vários meses (o início é `period`); ignorado no "ano todo". */
  endPeriod?: MonthPeriod,
  sort: TransactionSort = DEFAULT_TRANSACTION_SORT,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search) params.set("busca", filters.search);
  if (filters.category !== "all") params.set("categoria", filters.category);
  if (filters.subCategory !== "all") params.set("subcategoria", filters.subCategory);
  if (filters.account !== "all") params.set("conta", filters.account);
  if (filters.type !== "all") params.set("tipo", TYPE_TO_URL[filters.type]);
  if (filters.onlyReview) params.set("revisar", "1");
  if (!filters.showExcluded) params.set("sem_excluidas", "1");
  if (!isDefaultSort(sort)) {
    params.set("ordenar", SORT_TO_URL[sort.field]);
    params.set("ordem", sort.direction);
  }

  if (wholeYear) {
    params.set("ano", String(period.year));
  } else {
    const range = endPeriod && isBeforePeriod(period, endPeriod) ? endPeriod : undefined;
    // Com período de vários meses o início sempre vai: sem ele o fim não teria de onde partir.
    if (range || !isSamePeriod(period, currentPeriod(now))) params.set("mes", periodParam(period));
    if (range) params.set("ate", periodParam(range));
  }
  return params;
}

/**
 * O endereço de Transações já filtrado, para links de outras telas. O período só entra se não for o
 * mês atual (o padrão); sem ele a lista abre no mês compartilhado.
 */
export function transactionsPath(filters: Partial<TransactionFilters>, period?: MonthPeriod, now: Date = new Date()): string {
  const query = buildTransactionParams({ ...DEFAULT_TRANSACTION_FILTERS, ...filters }, period ?? currentPeriod(now), false, now).toString();
  return query ? `/transactions?${query}` : "/transactions";
}
