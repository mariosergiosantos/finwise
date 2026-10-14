#!/usr/bin/env node
// Copia as instituicoes do wealth-service para o core-finance-service (fase 2 do
// "instituicao pai, contas filhas"). Idempotente: pode rodar mais de uma vez.
//
// - Cada instituicao do wealth vira uma instituicao do core com o mesmo (user_id, name).
// - Se o core ja tem (user_id, name) — por exemplo criada pelo backfill de
//   accounts.institution_name — sigla e cor curadas no wealth prevalecem.
// - InstitutionProduct NAO e migrado: a conta passa a ser o "produto". Nenhuma conta e criada.
// - Contas do core com o mesmo nome (texto legado) sao vinculadas a instituicao.
//
// Uso:
//   WEALTH_DATABASE_URL=postgresql://.../wealth_db \
//   CORE_DATABASE_URL=postgresql://.../core_db \
//   node scripts/migrate-wealth-institutions-to-core.mjs [--dry-run]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'core-finance-service', 'package.json'));
const { Client } = require('pg');

const dryRun = process.argv.includes('--dry-run');
const wealthUrl = process.env.WEALTH_DATABASE_URL;
const coreUrl = process.env.CORE_DATABASE_URL;

if (!wealthUrl || !coreUrl) {
  console.error('Defina WEALTH_DATABASE_URL e CORE_DATABASE_URL.');
  process.exit(1);
}

const wealth = new Client({ connectionString: wealthUrl });
const core = new Client({ connectionString: coreUrl });

await wealth.connect();
await core.connect();

try {
  const { rows } = await wealth.query(
    'SELECT user_id, name, sigla, color FROM institutions ORDER BY user_id, name',
  );
  console.log(`${rows.length} instituicao(oes) encontrada(s) no wealth-service.`);

  await core.query('BEGIN');
  let upserted = 0;
  let linked = 0;

  for (const row of rows) {
    const res = await core.query(
      `INSERT INTO institutions (id, user_id, name, sigla, color, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, name)
       DO UPDATE SET sigla = EXCLUDED.sigla, color = EXCLUDED.color, updated_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [row.user_id, row.name, row.sigla, row.color],
    );
    upserted += 1;

    const link = await core.query(
      `UPDATE accounts SET institution_id = $1
       WHERE user_id = $2 AND institution_id IS NULL
         AND institution_name IS NOT NULL AND BTRIM(institution_name) = $3`,
      [res.rows[0].id, row.user_id, row.name],
    );
    linked += link.rowCount ?? 0;
  }

  if (dryRun) {
    await core.query('ROLLBACK');
    console.log(`[dry-run] ${upserted} instituicao(oes) seriam gravadas e ${linked} conta(s) vinculadas. Nada foi alterado.`);
  } else {
    await core.query('COMMIT');
    console.log(`${upserted} instituicao(oes) gravadas no core-finance-service; ${linked} conta(s) vinculadas.`);
  }
} catch (error) {
  await core.query('ROLLBACK').catch(() => {});
  console.error('Falha na migracao; nada foi gravado.', error);
  process.exitCode = 1;
} finally {
  await wealth.end();
  await core.end();
}
