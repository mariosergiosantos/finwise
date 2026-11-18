import type { Client } from 'pg';

/**
 * Copia investimentos e financiamentos do wealth_db para o core_db (cutover da unificacao do
 * wealth-service no core-finance-service). Roda numa transacao no banco de destino e e idempotente:
 * upsert por `id`, preservando `id`, `created_at` e `updated_at`.
 *
 * - `institution_id` e `account_id` so sobrevivem se existirem no core e forem do mesmo usuario;
 *   senao viram NULL (o texto `institution` fica). O wealth nao tinha FK, entao ha ids orfaos.
 * - Linha do wealth cujo `external_id` ja existe no core com outro `id` e ignorada: vale a do core,
 *   que veio de um sync mais recente. Pelo mesmo motivo, uma linha do core com `updated_at` MAIS NOVO
 *   que a do wealth (mesmo `id`) nao e sobrescrita (`skippedNewer`).
 * - `pruneBefore` recusa rodar com a origem inteira vazia (typo na URL apagaria tudo) e apaga do destino as linhas cujo `id` nao esta na origem e que foram criadas antes
 *   dessa data (apagadas na origem antes do congelamento). Linhas criadas depois nunca sao apagadas.
 * - `reverse` troca origem e destino (rollback do cutover) e copia os vinculos como estao.
 */
export interface CopyOptions {
  dryRun: boolean;
  pruneBefore?: Date;
  reverse?: boolean;
}

export interface TableReport {
  upserted: number;
  nulledInstitution: number;
  nulledAccount: number;
  skippedExternalConflict: number;
  /** Linhas do destino mais novas que as da origem: mantidas como estao. */
  skippedNewer: number;
  pruned: number;
}

export interface CopyReport {
  investments: TableReport;
  financings: TableReport;
}

interface TableSpec {
  name: 'investments' | 'financings';
  columns: string[];
  /** Colunas date/timestamp: lidas como texto para nao passar por fuso horario no Node. */
  asText: string[];
  hasAccount: boolean;
}

const COMMON_TAIL = ['description', 'shared_with_family', 'source', 'external_id', 'connection_id'];

const TABLES: TableSpec[] = [
  {
    name: 'investments',
    columns: [
      'id', 'user_id', 'name', 'type', 'institution', 'institution_id', 'account_id', 'amount', 'current_value',
      'start_date', 'end_date', 'rate', 'rate_type', 'status', ...COMMON_TAIL, 'quantity', 'unit_value', 'issuer',
      'last_synced_at', 'created_at', 'updated_at',
    ],
    asText: ['start_date', 'end_date', 'last_synced_at', 'created_at', 'updated_at'],
    hasAccount: true,
  },
  {
    name: 'financings',
    columns: [
      'id', 'user_id', 'name', 'type', 'institution', 'institution_id', 'total_amount', 'outstanding_amount',
      'monthly_payment', 'interest_rate', 'installments_total', 'installments_paid', 'start_date', 'end_date', 'status',
      ...COMMON_TAIL, 'cet', 'last_synced_at', 'created_at', 'updated_at',
    ],
    asText: ['start_date', 'end_date', 'last_synced_at', 'created_at', 'updated_at'],
    hasAccount: false,
  },
];

const emptyReport = (): TableReport => ({
  upserted: 0,
  nulledInstitution: 0,
  nulledAccount: 0,
  skippedExternalConflict: 0,
  skippedNewer: 0,
  pruned: 0,
});

type Row = Record<string, unknown>;

async function exists(client: Client, sql: string, params: unknown[]): Promise<boolean> {
  return ((await client.query(sql, params)).rowCount ?? 0) > 0;
}

async function copyTable(source: Client, target: Client, table: TableSpec, options: CopyOptions): Promise<TableReport> {
  const report = emptyReport();
  const validateLinks = !options.reverse;
  const select = table.columns.map((column) => (table.asText.includes(column) ? `${column}::text AS ${column}` : column));
  const { rows } = await source.query<Row>(`SELECT ${select.join(', ')} FROM ${table.name}`);

  const placeholders = table.columns.map((_, index) => `$${index + 1}`).join(', ');
  const updates = table.columns.filter((column) => column !== 'id').map((column) => `${column} = EXCLUDED.${column}`);
  const upsert = `INSERT INTO ${table.name} (${table.columns.join(', ')}) VALUES (${placeholders})
    ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}
    WHERE ${table.name}.updated_at <= EXCLUDED.updated_at`;

  for (const row of rows) {
    if (row.external_id && (await exists(target, `SELECT 1 FROM ${table.name} WHERE external_id = $1 AND id <> $2`, [row.external_id, row.id]))) {
      report.skippedExternalConflict += 1;
      continue;
    }

    if (validateLinks && row.institution_id && !(await exists(target, 'SELECT 1 FROM institutions WHERE id = $1 AND user_id = $2', [row.institution_id, row.user_id]))) {
      row.institution_id = null;
      report.nulledInstitution += 1;
    }

    if (validateLinks && table.hasAccount && row.account_id && !(await exists(target, 'SELECT 1 FROM accounts WHERE id = $1 AND user_id = $2', [row.account_id, row.user_id]))) {
      row.account_id = null;
      report.nulledAccount += 1;
    }

    const written = await target.query(upsert, table.columns.map((column) => row[column]));
    if (written.rowCount === 0) report.skippedNewer += 1;
    else report.upserted += 1;
  }

  if (options.pruneBefore) {
    const ids = rows.map((row) => row.id);
    const pruned = await target.query(`DELETE FROM ${table.name} WHERE NOT (id = ANY($1::uuid[])) AND created_at < $2::timestamp`, [
      ids,
      options.pruneBefore.toISOString(),
    ]);
    report.pruned = pruned.rowCount ?? 0;
  }

  return report;
}

export async function copyPositions(wealth: Client, core: Client, options: CopyOptions): Promise<CopyReport> {
  const [source, target] = options.reverse ? [core, wealth] : [wealth, core];
  const [investments, financings] = TABLES;

  if (options.pruneBefore) {
    const { rows } = await source.query<{ total: string }>(
      'SELECT (SELECT count(*) FROM investments) + (SELECT count(*) FROM financings) AS total',
    );
    if (Number(rows[0].total) === 0) {
      throw new Error('A origem esta vazia (investments e financings): --prune apagaria tudo do destino. Confira a URL do banco de origem.');
    }
  }

  await target.query('BEGIN');
  try {
    const report: CopyReport = {
      investments: await copyTable(source, target, investments, options),
      financings: await copyTable(source, target, financings, options),
    };
    await target.query(options.dryRun ? 'ROLLBACK' : 'COMMIT');
    return report;
  } catch (error) {
    await target.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/** Interpreta os argumentos da CLI (`--dry-run`, `--prune --freeze-at=<ISO>`, `--reverse`). */
export function parseCopyArgs(argv: string[]): CopyOptions {
  let dryRun = false;
  let reverse = false;
  let prune = false;
  let freezeAt: string | undefined;

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--reverse') reverse = true;
    else if (arg === '--prune') prune = true;
    else if (arg.startsWith('--freeze-at=')) freezeAt = arg.slice('--freeze-at='.length);
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  if (freezeAt !== undefined && !prune) {
    throw new Error('--freeze-at so faz sentido com --prune.');
  }

  if (!prune) return { dryRun, reverse, pruneBefore: undefined };

  const pruneBefore = freezeAt ? new Date(freezeAt) : undefined;
  if (!pruneBefore || Number.isNaN(pruneBefore.getTime())) {
    throw new Error('--prune exige --freeze-at=<data ISO valida>: sem ela apagaria o que o core criou depois do congelamento.');
  }

  return { dryRun, reverse, pruneBefore };
}
