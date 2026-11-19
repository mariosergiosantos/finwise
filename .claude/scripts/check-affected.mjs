#!/usr/bin/env node
// Roda lint, typecheck e testes só nos projetos afetados pelas mudanças.
//
//   node .claude/scripts/check-affected.mjs                 # mudanças não commitadas
//   node .claude/scripts/check-affected.mjs --base main     # + commits da branch desde main
//   node .claude/scripts/check-affected.mjs --coverage      # testes com cobertura (fechamento de feature)
//   node .claude/scripts/check-affected.mjs --only lint,typecheck
//   node .claude/scripts/check-affected.mjs --all           # todos os projetos
//
// Sai com código 1 se alguma etapa falhar. Não roda testes de integração nem E2E (precisam do stack).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import {
  PROJECTS,
  ROOT,
  affectedProjects,
  changedFiles,
  isTsSource,
  lintCommand,
  resolveBin,
  runTypecheck,
} from './lib/projects.mjs';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const option = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const steps = (option('only') ?? 'lint,typecheck,test').split(',');
const coverage = flag('coverage');

const projects = flag('all')
  ? PROJECTS.map((p) => ({ ...p, files: [] }))
  : affectedProjects(changedFiles({ base: option('base') }).filter((f) => !f.endsWith('.md'))); // doc não dispara testes

if (projects.length === 0) {
  console.log('Nenhum projeto afetado pelas mudanças.');
  process.exit(0);
}

function run(label, cmd) {
  const started = Date.now();
  const res = spawnSync(cmd.command, cmd.args, {
    cwd: cmd.cwd,
    encoding: 'utf8',
    shell: cmd.shell ?? false,
    maxBuffer: 64 * 1024 * 1024,
  });
  const ok = res.status === 0;
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${label} (${secs}s)`);
  if (!ok) {
    const out = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim().split('\n');
    console.log(out.slice(-60).map((l) => `      ${l}`).join('\n'));
  }
  return ok;
}

const results = [];
for (const project of projects) {
  console.log(`\n== ${project.dir}`);
  for (const step of steps) {
    let cmd = null;
    if (step === 'lint') {
      // Hubs: lint do projeto todo (é o que o CI roda). Backends: só os arquivos alterados quando
      // houver, porque o lint da raiz cobre os 7 serviços e tem achados antigos fora do seu diff.
      const lintFiles = project.kind === 'backend' ? project.files.filter(isTsSource) : [];
      const c = lintCommand(project, lintFiles);
      const bin = c && resolveBin(c);
      if (bin) cmd = { command: process.execPath, args: [bin, ...c.args], cwd: c.cwd };
    } else if (step === 'typecheck') {
      const started = Date.now();
      const r = runTypecheck(project, project.files.filter(isTsSource));
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      if (r.skipped) {
        console.log(`--    typecheck (${r.skipped})`);
        continue;
      }
      const label = project.kind === 'frontend' ? 'typecheck (só arquivos alterados)' : 'typecheck';
      console.log(`${r.ok ? 'ok  ' : 'FALHA'} ${label} (${secs}s)`);
      if (!r.ok) console.log(r.output.split('\n').slice(0, 60).map((l) => `      ${l}`).join('\n'));
      results.push({ project: project.dir, step, ok: r.ok });
      continue;
    } else if (step === 'test') {
      const script = coverage && project.kind !== 'e2e' ? 'test:coverage' : 'test';
      // e2e precisa do stack de pé; fica de fora aqui (agent qa-engineer).
      if (project.kind !== 'e2e') {
        cmd = { command: 'npm', args: ['run', script], cwd: path.join(ROOT, project.dir), shell: true };
      }
    }
    if (!cmd) {
      console.log(`--    ${step} (não se aplica)`);
      continue;
    }
    results.push({ project: project.dir, step, ok: run(step, cmd) });
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\nResumo: ${results.length - failed.length}/${results.length} etapas ok.`);
for (const f of failed) console.log(`  FALHA ${f.project} ${f.step}`);
process.exit(failed.length ? 1 : 0);
