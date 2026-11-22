#!/usr/bin/env node
// Roda os testes de integracao dos 6 backends em paralelo na mesma maquina.
//
// Cada servico tem portas proprias no host (Postgres/Redis/WireMock, ver o
// podman-compose.integration.yml e o .env.integration dele), entao os composes
// nao se atropelam. Por servico: sobe o compose (projeto `integration-<servico>`),
// carrega o .env.integration, aplica o schema Prisma, roda o Jest e derruba a
// infra ao fim, mesmo com falha.
//
// Uso (a partir de qualquer pasta; os caminhos sao relativos a raiz do repo):
//   node scripts/test-integration-all.mjs [--only auth-service,billing-service]
//                                         [--jobs N] [--keep] [-- <args do jest>]
//
//   --only  lista de servicos separados por virgula (aceita sem o sufixo `-service`)
//   --jobs  quantos servicos ao mesmo tempo (padrao 3; 6 roda todos juntos)
//   --keep  nao derruba a infra ao fim (para investigar; limpe com `down -v`)
//
// Variavel: INTEGRATION_COMPOSE (padrao `podman compose`; `docker compose` nas sessoes de nuvem).
//
// Sem dependencias: so o Node e o Podman.

import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG_DIR = path.join(ROOT, 'tmp', 'integration');
const COMPOSE_FILE = 'podman-compose.integration.yml';
// Nas sessoes de agente na nuvem ha Docker, nao Podman: INTEGRATION_COMPOSE='docker compose'.
const COMPOSE = process.env.INTEGRATION_COMPOSE ?? 'podman compose';
const ALL_SERVICES = [
  'auth-service',
  'billing-service',
  'core-finance-service',
  'admin-service',
  'ai-service',
  'notification-service',
];

function parseArgs(argv) {
  const options = { only: ALL_SERVICES, jobs: 3, keep: false, jestArgs: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      options.jestArgs = argv.slice(i + 1);
      break;
    } else if (arg === '--keep') {
      options.keep = true;
    } else if (arg === '--only' || arg.startsWith('--only=')) {
      const value = arg === '--only' ? argv[++i] : arg.slice('--only='.length);
      if (!value) fail('--only precisa de uma lista de servicos.');
      options.only = value.split(',').map((name) => {
        const trimmed = name.trim();
        const full = trimmed.endsWith('-service') ? trimmed : `${trimmed}-service`;
        if (!ALL_SERVICES.includes(full)) fail(`Servico desconhecido: ${trimmed}. Validos: ${ALL_SERVICES.join(', ')}`);
        return full;
      });
    } else if (arg === '--jobs' || arg.startsWith('--jobs=')) {
      const value = Number(arg === '--jobs' ? argv[++i] : arg.slice('--jobs='.length));
      if (!Number.isInteger(value) || value < 1) fail('--jobs precisa de um inteiro >= 1.');
      options.jobs = value;
    } else {
      fail(`Opcao desconhecida: ${arg}`);
    }
  }
  return options;
}

function fail(message) {
  console.error(`[integration-all] ${message}`);
  process.exit(2);
}

// Le o .env.integration linha a linha, como o CI faz com o GITHUB_ENV: sem `source`
// e sem interpretar aspas (as chaves Ed25519 em JSON quebram com `source`). So remove
// as aspas externas quando abrem e fecham com o mesmo caractere.
function loadEnvFile(file) {
  const env = {};
  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1);
    const first = value[0];
    if (value.length >= 2 && (first === '"' || first === "'") && value[value.length - 1] === first) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const children = new Set();
let aborting = false;

// Roda uma linha de comando (via shell, para achar npx/npm no Windows) e grava a saida no log.
function run(commandLine, { cwd, env, log }) {
  return new Promise((resolve) => {
    log.write(`\n$ ${commandLine}\n`);
    const child = spawn(commandLine, { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    child.stdout.on('data', (chunk) => log.write(chunk));
    child.stderr.on('data', (chunk) => log.write(chunk));
    child.on('error', (error) => {
      log.write(`[integration-all] falha ao executar: ${error.message}\n`);
      children.delete(child);
      resolve(1);
    });
    child.on('close', (code) => {
      children.delete(child);
      resolve(code ?? 1);
    });
  });
}

function composeCommand(service, args) {
  return `${COMPOSE} -p integration-${service} -f ${COMPOSE_FILE} ${args}`;
}

function summarizeTests(logText) {
  const line = logText.split(/\r?\n/).reverse().find((l) => /^Tests:\s/.test(l));
  if (!line) return '-';
  const total = /(\d+) total/.exec(line)?.[1];
  const passed = /(\d+) passed/.exec(line)?.[1] ?? '0';
  const failed = /(\d+) failed/.exec(line)?.[1];
  return failed ? `${failed} falhas, ${passed} ok, ${total} total` : `${passed}/${total}`;
}

async function runService(service, options) {
  const startedAt = Date.now();
  const serviceDir = path.join(ROOT, service);
  const logFile = path.join(LOG_DIR, `${service}.log`);
  const log = createWriteStream(logFile, { flags: 'w' });
  const result = { service, ok: false, stage: 'infra', tests: '-', seconds: 0, logFile };
  const say = (message) => console.log(`[${service}] ${message}`);

  const env = {
    ...process.env,
    ...loadEnvFile(path.join(serviceDir, '.env.integration')),
    EXPORT_DIR: path.join(serviceDir, 'tmp', 'integration-exports'),
  };
  const ctx = { cwd: serviceDir, env, log };

  try {
    // Sobras de uma execucao interrompida dariam banco sujo: comeca sempre do zero.
    await run(composeCommand(service, 'down -v'), ctx);

    say('subindo Postgres/Redis/WireMock...');
    if ((await run(composeCommand(service, 'up -d --wait'), ctx)) !== 0) return result;

    result.stage = 'schema';
    // admin-service nao tem pasta de migrations: o schema vem de db push.
    const prismaCommand = existsSync(path.join(serviceDir, 'prisma', 'migrations'))
      ? 'npx prisma migrate deploy'
      : 'npx prisma db push';
    say(`aplicando schema (${prismaCommand.replace('npx prisma ', '')})...`);
    if ((await run(prismaCommand, ctx)) !== 0) return result;

    result.stage = 'jest';
    say('rodando Jest de integracao...');
    const extra = options.jestArgs.length ? ` -- ${options.jestArgs.join(' ')}` : '';
    const code = await run(`npm run test:integration:ci${extra}`, ctx);
    result.ok = code === 0;
    return result;
  } finally {
    if (!options.keep) {
      say('derrubando a infra...');
      await run(composeCommand(service, 'down -v'), ctx);
    } else {
      say(`infra mantida; para limpar: (cd ${service} && ${composeCommand(service, 'down -v')})`);
    }
    await new Promise((resolve) => log.end(resolve));
    result.tests = summarizeTests(readFileSync(logFile, 'utf8'));
    result.seconds = (Date.now() - startedAt) / 1000;
    say(`${result.ok ? 'OK' : 'FALHOU'} em ${result.seconds.toFixed(0)}s (${result.tests}). Log: ${path.relative(ROOT, logFile)}`);
  }
}

function printTable(results, wallSeconds) {
  const rows = results.map((r) => [
    r.service,
    r.ok ? 'OK' : `FALHOU (${r.stage})`,
    r.tests,
    `${r.seconds.toFixed(0)}s`,
  ]);
  const header = ['servico', 'resultado', 'testes', 'duracao'];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  console.log('\n' + fmt(header));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of rows) console.log(fmt(row));
  const sum = results.reduce((total, r) => total + r.seconds, 0);
  console.log(`\nSoma das duracoes (equivale ao sequencial): ${sum.toFixed(0)}s; tempo total real: ${wallSeconds.toFixed(0)}s.`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  mkdirSync(LOG_DIR, { recursive: true });

  const startedAt = Date.now();
  const queue = [...options.only];
  const results = [];
  console.log(`[integration-all] ${queue.length} servico(s), ate ${options.jobs} ao mesmo tempo. Logs em tmp/integration/.`);

  const worker = async () => {
    while (queue.length > 0 && !aborting) {
      const service = queue.shift();
      results.push(await runService(service, options));
    }
  };
  await Promise.all(Array.from({ length: Math.min(options.jobs, queue.length) }, worker));

  results.sort((a, b) => ALL_SERVICES.indexOf(a.service) - ALL_SERVICES.indexOf(b.service));
  printTable(results, (Date.now() - startedAt) / 1000);
  process.exit(results.length > 0 && results.every((r) => r.ok) ? 0 : 1);
}

process.on('SIGINT', () => {
  if (aborting) process.exit(130);
  aborting = true;
  console.error('\n[integration-all] interrompido; encerrando os testes e derrubando a infra (Ctrl+C de novo para sair ja).');
  for (const child of children) child.kill();
  // Cada servico derruba a propria infra no `finally`; se ainda houver sobra, o proximo `up` recomeca do zero.
  setTimeout(() => process.exit(130), 60_000).unref();
});

main().catch((error) => {
  console.error('[integration-all] erro inesperado:', error);
  process.exit(1);
});
