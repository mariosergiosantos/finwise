/**
 * Evolucao do patrimonio mes a mes. Funcoes puras: recebem os itens ja lidos do banco e fazem a
 * conta em centavos.
 *
 * - Contas e cartoes tem historico de transacoes, entao o passado e reconstruido a partir do saldo de hoje.
 *   Na conta conectada isso e estimativa (inclusive antes do historico que o banco entregou: zerar criaria
 *   um salto falso); se o mes foi gravado, vale o valor gravado.
 * - Investimentos e financiamentos so tem o valor de hoje. Antes da primeira gravacao o valor e
 *   desconhecido (`null`), nunca chutado.
 */

export interface AccountPosition {
  id: string;
  isCard: boolean;
  /** Saldo informado pelo banco (Open Finance). */
  connected: boolean;
  /** Saldo de hoje; cartao com divida e negativo. */
  balance: number;
  archivedAt: Date | null;
}

export interface AssetPosition {
  id: string;
  active: boolean;
  value: number;
  startDate: Date;
  /** Num item encerrado, o encerramento foi no maximo aqui. */
  updatedAt: Date;
}

export interface MonthSnapshot {
  itemId: string;
  /** YYYY-MM */
  month: string;
  amount: number;
}

export interface LaterMovement {
  accountId: string;
  type: 'income' | 'expense';
  amount: number;
  date: Date;
  /** "Ajustar saldo": mostra dinheiro que ja existia, nao dinheiro que entrou naquele dia. */
  isBalanceAdjustment: boolean;
}

export interface NetWorthInput {
  /** YYYY-MM em ordem crescente; o ultimo e o mes corrente. */
  months: string[];
  accounts: AccountPosition[];
  investments: AssetPosition[];
  financings: AssetPosition[];
  /** Transacoes confirmadas dessas contas depois do fim do primeiro mes. */
  laterMovements: LaterMovement[];
  snapshots: MonthSnapshot[];
}

export interface NetWorthMonth {
  month: string;
  accounts: number;
  investments: number | null;
  financings: number | null;
  /** Divida nos cartoes, sempre >= 0. */
  creditCards: number;
  total: number | null;
  estimated: boolean;
  current: boolean;
}

const toCents = (value: number): number => Math.round(value * 100);
const fromCents = (cents: number): number => cents / 100;

export function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** Primeiro dia do mes, como guardado em `net_worth_snapshots.month`. */
export function monthStart(month: string): Date {
  return new Date(`${month}-01T00:00:00.000Z`);
}

export function monthEnd(month: string): Date {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0, 23, 59, 59, 999));
}

export function monthsEndingAt(today: Date, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    monthKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (count - 1 - index), 1))));
}

type Figure = { cents: number; estimated: boolean };

class SnapshotIndex {
  private readonly byItem = new Map<string, Map<string, number>>();
  readonly firstMonth: string | null;

  constructor(snapshots: MonthSnapshot[]) {
    let first: string | null = null;
    for (const { itemId, month, amount } of snapshots) {
      const months = this.byItem.get(itemId) ?? new Map<string, number>();
      months.set(month, toCents(amount));
      this.byItem.set(itemId, months);
      if (first === null || month < first) first = month;
    }
    this.firstMonth = first;
  }

  at(itemId: string, month: string): number | undefined {
    return this.byItem.get(itemId)?.get(month);
  }

  /** Ultimo valor gravado antes de `month`. */
  before(itemId: string, month: string): number | undefined {
    const earlier = [...(this.byItem.get(itemId) ?? [])].filter(([key]) => key < month).sort(([a], [b]) => b.localeCompare(a));
    return earlier[0]?.[1];
  }
}

function accountFigure(account: AccountPosition, month: string, movements: LaterMovement[], snapshots: SnapshotIndex): Figure {
  const recorded = snapshots.at(account.id, month);
  if (recorded !== undefined) return { cents: recorded, estimated: false };

  const end = monthEnd(month).getTime();
  let cents = toCents(account.balance);
  let estimated = account.connected;
  for (const movement of movements) {
    if (movement.date.getTime() <= end) continue;
    if (movement.isBalanceAdjustment) {
      estimated = true;
      continue;
    }
    cents -= movement.type === 'income' ? toCents(movement.amount) : -toCents(movement.amount);
  }
  return { cents, estimated };
}

/** `null` = o item existia no mes, mas ninguem gravou quanto valia. */
function assetFigure(asset: AssetPosition, month: string, snapshots: SnapshotIndex): Figure | null {
  const recorded = snapshots.at(asset.id, month);
  if (recorded !== undefined) return { cents: recorded, estimated: false };
  const end = monthEnd(month).getTime();
  // Desde a primeira gravacao, item sem linha no mes nao estava no app ou ja tinha sido encerrado.
  const recordedEra = snapshots.firstMonth !== null && month >= snapshots.firstMonth;
  if (!asset.active) return recordedEra || asset.startDate.getTime() > end || asset.updatedAt.getTime() <= end ? { cents: 0, estimated: false } : null;

  // Servico parado o mes inteiro: o ultimo valor gravado e a melhor informacao.
  const previous = snapshots.before(asset.id, month);
  if (previous !== undefined) return { cents: previous, estimated: true };

  if (asset.startDate.getTime() > end) return { cents: 0, estimated: false };
  // Ja existia, mas so foi cadastrado depois: o total segue, marcado como estimativa.
  return recordedEra ? { cents: 0, estimated: true } : null;
}

function sumAssets(assets: AssetPosition[], month: string, current: boolean, snapshots: SnapshotIndex): { cents: number | null; estimated: boolean } {
  let cents = 0;
  let estimated = false;
  for (const asset of assets) {
    const figure = current ? { cents: asset.active ? toCents(asset.value) : 0, estimated: false } : assetFigure(asset, month, snapshots);
    if (figure === null) return { cents: null, estimated: true };
    cents += figure.cents;
    estimated = estimated || figure.estimated;
  }
  return { cents, estimated };
}

export function buildNetWorthHistory(input: NetWorthInput): NetWorthMonth[] {
  const snapshots = new SnapshotIndex(input.snapshots);
  const movementsByAccount = new Map<string, LaterMovement[]>();
  for (const movement of input.laterMovements) {
    const list = movementsByAccount.get(movement.accountId) ?? [];
    list.push(movement);
    movementsByAccount.set(movement.accountId, list);
  }

  return input.months.map((month, index) => {
    const current = index === input.months.length - 1;
    const end = monthEnd(month).getTime();
    let accounts = 0;
    let creditCards = 0;
    let estimated = false;

    for (const account of input.accounts) {
      // Arquivada: o resumo de contas a ignora, entao ela sai a partir do mes do arquivamento.
      if (account.archivedAt && (current || account.archivedAt.getTime() <= end)) continue;
      const figure = current
        ? { cents: toCents(account.balance), estimated: false }
        : accountFigure(account, month, movementsByAccount.get(account.id) ?? [], snapshots);
      if (account.isCard) creditCards += Math.max(0, -figure.cents);
      else accounts += figure.cents;
      estimated = estimated || figure.estimated;
    }

    const investments = sumAssets(input.investments, month, current, snapshots);
    const financings = sumAssets(input.financings, month, current, snapshots);
    const total = investments.cents === null || financings.cents === null
      ? null
      : accounts + investments.cents - financings.cents - creditCards;

    return {
      month,
      accounts: fromCents(accounts),
      investments: investments.cents === null ? null : fromCents(investments.cents),
      financings: financings.cents === null ? null : fromCents(financings.cents),
      creditCards: fromCents(creditCards),
      total: total === null ? null : fromCents(total),
      estimated: estimated || investments.estimated || financings.estimated,
      current,
    };
  });
}
