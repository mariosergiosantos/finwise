#!/usr/bin/env tsx
// Copia investimentos e financiamentos do wealth_db para o core_db (ou o inverso, com --reverse).
// Idempotente. Ver o cabecalho de wealth-positions-copy.ts e o runbook do cutover no plano
// docs/superpowers/plans/2026-11-17-unificar-wealth-no-core-finance.md.
//
// Uso (em core-finance-service/):
//   WEALTH_DATABASE_URL=postgresql://.../wealth_db \
//   CORE_DATABASE_URL=postgresql://.../core_db \
//   npx tsx src/scripts/migrate-wealth-positions.ts [--dry-run] [--prune --freeze-at=<ISO>] [--reverse]
import { Client } from 'pg';
import { copyPositions, parseCopyArgs } from './wealth-positions-copy';

async function main(): Promise<void> {
  const wealthUrl = process.env.WEALTH_DATABASE_URL;
  const coreUrl = process.env.CORE_DATABASE_URL;

  if (!wealthUrl || !coreUrl) {
    throw new Error('Defina WEALTH_DATABASE_URL e CORE_DATABASE_URL.');
  }

  const options = parseCopyArgs(process.argv.slice(2));
  const wealth = new Client({ connectionString: wealthUrl });
  const core = new Client({ connectionString: coreUrl });
  await wealth.connect();
  await core.connect();

  try {
    const report = await copyPositions(wealth, core, options);
    const direction = options.reverse ? 'core -> wealth' : 'wealth -> core';
    console.log(`${options.dryRun ? '[dry-run, nada foi gravado] ' : ''}Copia ${direction}:`);
    console.table(report);
  } finally {
    await wealth.end();
    await core.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
