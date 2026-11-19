import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { copyPositions } from '../../scripts/wealth-positions-copy';

// O "wealth_db" do teste e um schema do mesmo Postgres (sem enums nem FKs, como o original so que em texto).
const DB_URL = (process.env.DATABASE_URL as string).replace(/\?.*$/, '');
const USER = randomUUID();
const OTHER_USER = randomUUID();

const WEALTH_DDL = `
  CREATE SCHEMA wealth_legacy;
  CREATE TABLE wealth_legacy.investments (
    id uuid PRIMARY KEY, user_id uuid NOT NULL, name text NOT NULL, type text NOT NULL DEFAULT 'fixed_income',
    institution text, institution_id uuid, account_id uuid, amount numeric(14,2) NOT NULL, current_value numeric(14,2),
    start_date date NOT NULL DEFAULT CURRENT_DATE, end_date date, rate numeric(8,4), rate_type text,
    status text NOT NULL DEFAULT 'active', description text, shared_with_family boolean NOT NULL DEFAULT false,
    source text NOT NULL DEFAULT 'manual', external_id text UNIQUE, connection_id uuid, quantity numeric(18,6),
    unit_value numeric(14,4), issuer text, last_synced_at timestamp(3),
    created_at timestamp(3) NOT NULL DEFAULT now(), updated_at timestamp(3) NOT NULL DEFAULT now()
  );
  CREATE TABLE wealth_legacy.financings (
    id uuid PRIMARY KEY, user_id uuid NOT NULL, name text NOT NULL, type text NOT NULL DEFAULT 'personal',
    institution text, institution_id uuid, total_amount numeric(14,2) NOT NULL, outstanding_amount numeric(14,2) NOT NULL,
    monthly_payment numeric(14,2) NOT NULL, interest_rate numeric(8,4), installments_total int NOT NULL,
    installments_paid int NOT NULL DEFAULT 0, start_date date NOT NULL DEFAULT CURRENT_DATE, end_date date,
    status text NOT NULL DEFAULT 'active', description text, shared_with_family boolean NOT NULL DEFAULT false,
    source text NOT NULL DEFAULT 'manual', external_id text UNIQUE, connection_id uuid, cet numeric(8,4),
    last_synced_at timestamp(3), created_at timestamp(3) NOT NULL DEFAULT now(), updated_at timestamp(3) NOT NULL DEFAULT now()
  );
`;

let core: Client;
let wealth: Client;

beforeAll(async () => {
  core = new Client({ connectionString: DB_URL });
  wealth = new Client({ connectionString: DB_URL, options: '-c search_path=wealth_legacy' });
  await core.connect();
  await wealth.connect();
});

afterAll(async () => {
  await core.query('DROP SCHEMA IF EXISTS wealth_legacy CASCADE');
  await core.end();
  await wealth.end();
});

beforeEach(async () => {
  await core.query('DROP SCHEMA IF EXISTS wealth_legacy CASCADE');
  await core.query(WEALTH_DDL);
  for (const table of ['investments', 'financings', 'accounts', 'institutions']) await core.query(`DELETE FROM ${table}`);
});

async function insert(client: Client, table: string, row: Record<string, unknown>): Promise<Record<string, unknown>> {
  const columns = Object.keys(row);
  const params = columns.map((_, index) => `$${index + 1}`).join(', ');
  await client.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${params})`, Object.values(row));
  return row;
}

const wealthInvestment = (over: Record<string, unknown> = {}) =>
  insert(wealth, 'investments', { id: randomUUID(), user_id: USER, name: 'CDB', amount: 1000, ...over });

const wealthFinancing = (over: Record<string, unknown> = {}) =>
  insert(wealth, 'financings', {
    id: randomUUID(), user_id: USER, name: 'Carro', total_amount: 5000, outstanding_amount: 4000, monthly_payment: 100,
    installments_total: 50, ...over,
  });

const coreInstitution = async (userId = USER) => {
  const id = randomUUID();
  await core.query(
    `INSERT INTO institutions (id, user_id, name, sigla, color, updated_at) VALUES ($1, $2, $3, 'BCO', '#000', now())`,
    [id, userId, `Banco ${id}`],
  );
  return id;
};

const coreAccount = async (userId = USER) => {
  const id = randomUUID();
  await core.query(`INSERT INTO accounts (id, user_id, name, updated_at) VALUES ($1, $2, 'Conta', now())`, [id, userId]);
  return id;
};

const coreInvestment = (over: Record<string, unknown> = {}) =>
  insert(core, 'investments', { id: randomUUID(), user_id: USER, name: 'CDB', amount: 1000, updated_at: new Date(), ...over });

const run = (options: Partial<Parameters<typeof copyPositions>[2]> = {}) =>
  copyPositions(wealth, core, { dryRun: false, ...options });

const count = async (client: Client, table: string) => Number((await client.query(`SELECT count(*) FROM ${table}`)).rows[0].count);

describe('copyPositions: wealth_db -> core_db', () => {
  it('copia investimentos e financiamentos preservando id e datas', async () => {
    const inv = await wealthInvestment({
      amount: '1000.50', start_date: '2026-02-03', end_date: '2030-01-01', created_at: '2026-01-02 03:04:05.678',
      updated_at: '2026-01-03 04:05:06.789', rate_type: 'prefixado', source: 'open_finance', external_id: 'ext-inv',
    });
    const fin = await wealthFinancing({ start_date: '2026-03-04', created_at: '2026-01-02 03:04:05.678', cet: '0.2900' });

    const report = await run();

    const copiedInv = (await core.query(
      'SELECT id, amount::text, start_date::text, end_date::text, created_at::text, updated_at::text, rate_type::text, source::text, external_id FROM investments',
    )).rows[0];
    expect(copiedInv).toEqual({
      id: inv.id, amount: '1000.50', start_date: '2026-02-03', end_date: '2030-01-01', created_at: '2026-01-02 03:04:05.678',
      updated_at: '2026-01-03 04:05:06.789', rate_type: 'prefixado', source: 'open_finance', external_id: 'ext-inv',
    });
    const copiedFin = (await core.query('SELECT id, start_date::text, created_at::text, cet::text FROM financings')).rows[0];
    expect(copiedFin).toEqual({ id: fin.id, start_date: '2026-03-04', created_at: '2026-01-02 03:04:05.678', cet: '0.2900' });
    expect(report.investments.upserted).toBe(1);
    expect(report.financings.upserted).toBe(1);
  });

  it('institution_id inexistente no core (ou de outro usuário) vira NULL e mantém o texto institution', async () => {
    const mine = await coreInstitution(USER);
    const others = await coreInstitution(OTHER_USER);
    await wealthInvestment({ name: 'Orfa', institution: 'Banco Antigo', institution_id: randomUUID() });
    await wealthInvestment({ name: 'De outro', institution: 'Banco X', institution_id: others });
    await wealthInvestment({ name: 'Valida', institution: 'Banco Meu', institution_id: mine });
    await wealthFinancing({ name: 'Órfão', institution: 'Banco Antigo', institution_id: randomUUID() });

    const report = await run();

    const rows = (await core.query('SELECT name, institution, institution_id FROM investments ORDER BY name')).rows;
    expect(rows).toEqual([
      { name: 'De outro', institution: 'Banco X', institution_id: null },
      { name: 'Orfa', institution: 'Banco Antigo', institution_id: null },
      { name: 'Valida', institution: 'Banco Meu', institution_id: mine },
    ]);
    expect((await core.query('SELECT institution, institution_id FROM financings')).rows).toEqual([
      { institution: 'Banco Antigo', institution_id: null },
    ]);
    expect(report.investments.nulledInstitution).toBe(2);
    expect(report.financings.nulledInstitution).toBe(1);
  });

  it('account_id inexistente no core (ou de outro usuário) vira NULL', async () => {
    const mine = await coreAccount(USER);
    const others = await coreAccount(OTHER_USER);
    await wealthInvestment({ name: 'Orfa', account_id: randomUUID() });
    await wealthInvestment({ name: 'De outro', account_id: others });
    await wealthInvestment({ name: 'Valida', account_id: mine });

    const report = await run();

    const rows = (await core.query('SELECT name, account_id FROM investments ORDER BY name')).rows;
    expect(rows).toEqual([
      { name: 'De outro', account_id: null },
      { name: 'Orfa', account_id: null },
      { name: 'Valida', account_id: mine },
    ]);
    expect(report.investments.nulledAccount).toBe(2);
  });

  it('rodar duas vezes não duplica nada e reflete a mudança no wealth', async () => {
    const inv = await wealthInvestment();
    await wealthFinancing();

    await run();
    await wealth.query('UPDATE investments SET name = $1 WHERE id = $2', ['CDB renomeado', inv.id]);
    const second = await run();

    expect(await count(core, 'investments')).toBe(1);
    expect(await count(core, 'financings')).toBe(1);
    expect((await core.query('SELECT name FROM investments')).rows).toEqual([{ name: 'CDB renomeado' }]);
    expect(second.investments.upserted).toBe(1);
  });

  it('external_id já existente no core com outro id é ignorado e contado', async () => {
    const existing = await coreInvestment({ external_id: 'ext-1', name: 'Do sync no core' });
    await wealthInvestment({ external_id: 'ext-1', name: 'Do wealth' });
    await wealthInvestment({ name: 'Sem external' });

    const report = await run();

    expect((await core.query('SELECT id, name FROM investments ORDER BY name')).rows).toEqual([
      { id: existing.id, name: 'Do sync no core' },
      expect.objectContaining({ name: 'Sem external' }),
    ]);
    expect(report.investments.skippedExternalConflict).toBe(1);
    expect(report.investments.upserted).toBe(1);
  });

  it('--prune apaga só o que sumiu do wealth antes do freeze-at e preserva linhas novas do core', async () => {
    const kept = await wealthInvestment({ name: 'Segue no wealth' });
    await coreInvestment({ name: 'Apagada no wealth', created_at: '2026-01-01 00:00:00' });
    const created = await coreInvestment({ name: 'Criada no core após o freeze', created_at: '2026-11-18 12:00:00' });

    const report = await run({ pruneBefore: new Date('2026-11-18T10:00:00Z') });

    const names = (await core.query('SELECT name FROM investments ORDER BY name')).rows.map((row) => row.name);
    expect(names).toEqual(['Criada no core após o freeze', 'Segue no wealth']);
    expect(names).not.toContain('Apagada no wealth');
    expect(report.investments.pruned).toBe(1);
    expect((await core.query('SELECT id FROM investments WHERE id = $1', [kept.id])).rowCount).toBe(1);
    expect((await core.query('SELECT id FROM investments WHERE id = $1', [created.id])).rowCount).toBe(1);
  });

  it('não sobrescreve uma linha do core mais nova que a do wealth (sync no intervalo entre as cópias)', async () => {
    const stale = await wealthInvestment({ name: 'Valor velho', amount: 100, updated_at: '2026-11-01 10:00:00' });
    await coreInvestment({ id: stale.id, name: 'Valor novo do sync', amount: 999, updated_at: '2026-11-18 11:00:00' });
    const fresh = await wealthInvestment({ name: 'Wealth mais novo', amount: 300, updated_at: '2026-11-18 12:00:00' });
    await coreInvestment({ id: fresh.id, name: 'Core mais velho', amount: 1, updated_at: '2026-11-01 10:00:00' });

    const report = await run();

    const rows = (await core.query('SELECT id, name, amount::text FROM investments ORDER BY amount')).rows;
    expect(rows).toEqual([
      { id: fresh.id, name: 'Wealth mais novo', amount: '300.00' },
      { id: stale.id, name: 'Valor novo do sync', amount: '999.00' },
    ]);
    expect(report.investments).toMatchObject({ upserted: 1, skippedNewer: 1 });
  });

  it('--prune com a origem totalmente vazia é recusado e não apaga nada (typo na URL do wealth)', async () => {
    await coreInvestment({ name: 'Não pode sumir', created_at: '2026-01-01 00:00:00' });

    await expect(run({ pruneBefore: new Date('2026-11-18T10:00:00Z') })).rejects.toThrow('vazia');

    expect(await count(core, 'investments')).toBe(1);
  });

  it('--prune com só um lado vazio na origem segue normal: o outro lado também foi apagado lá', async () => {
    await wealthInvestment({ name: 'Segue' });
    await coreInvestment({ name: 'Apagada', created_at: '2026-01-01 00:00:00' });

    const report = await run({ pruneBefore: new Date('2026-11-18T10:00:00Z') });

    expect(report.investments.pruned).toBe(1);
    expect(report.financings.pruned).toBe(0);
  });

  it('sem --prune nada é apagado do core', async () => {
    await coreInvestment({ name: 'Só no core', created_at: '2026-01-01 00:00:00' });

    await run();

    expect(await count(core, 'investments')).toBe(1);
  });

  it('--dry-run não grava nada', async () => {
    await wealthInvestment();
    await wealthFinancing();

    const report = await run({ dryRun: true });

    expect(report.investments.upserted).toBe(1);
    expect(await count(core, 'investments')).toBe(0);
    expect(await count(core, 'financings')).toBe(0);
  });

  it('--reverse copia do core para o wealth sem exigir vínculos', async () => {
    const institutionId = await coreInstitution();
    const accountId = await coreAccount();
    const inv = await coreInvestment({ name: 'Criada no core', institution_id: institutionId, account_id: accountId });

    const report = await run({ reverse: true });

    expect((await wealth.query('SELECT id, institution_id, account_id FROM investments')).rows).toEqual([
      { id: inv.id, institution_id: institutionId, account_id: accountId },
    ]);
    expect(report.investments).toMatchObject({ upserted: 1, nulledInstitution: 0, nulledAccount: 0 });
  });
});
