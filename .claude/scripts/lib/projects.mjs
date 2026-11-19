// Mapa dos projetos do monorepo e descoberta dos projetos afetados pelas mudanças.
// Usado pelos hooks (.claude/hooks/) e pelo check-affected.mjs.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const BACKENDS = [
  'auth-service',
  'billing-service',
  'core-finance-service',
  'wealth-service',
  'admin-service',
  'ai-service',
  'notification-service',
];
const FRONTENDS = ['finwise-hub', 'admin-hub'];

export const PROJECTS = [
  ...BACKENDS.map((dir) => ({ dir, kind: 'backend' })),
  ...FRONTENDS.map((dir) => ({ dir, kind: 'frontend' })),
  { dir: 'e2e', kind: 'e2e' },
];

/** Caminho relativo à raiz, com barras normais. */
export function toRepoPath(file) {
  const abs = path.isAbsolute(file) ? file : path.resolve(ROOT, file);
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

export function projectOf(file) {
  const rel = toRepoPath(file);
  return PROJECTS.find((p) => rel.startsWith(`${p.dir}/`)) ?? null;
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Arquivos alterados: não commitados + não rastreados e, se `base` vier, também os commits da
 * branch desde o merge-base com `base`.
 */
export function changedFiles({ base } = {}) {
  const files = new Set([
    ...git(['diff', '--name-only', 'HEAD']),
    ...git(['ls-files', '--others', '--exclude-standard']),
  ]);
  if (base) for (const f of git(['diff', '--name-only', `${base}...HEAD`])) files.add(f);
  return [...files].filter((f) => existsSync(path.join(ROOT, f)));
}

export function affectedProjects(files) {
  const byDir = new Map();
  for (const f of files) {
    const p = projectOf(f);
    if (!p) continue;
    if (!byDir.has(p.dir)) byDir.set(p.dir, { ...p, files: [] });
    byDir.get(p.dir).files.push(toRepoPath(f));
  }
  return [...byDir.values()];
}

const TS_SOURCE = /\.(ts|tsx|mts|cts)$/;
export const isTsSource = (f) => TS_SOURCE.test(f) && !f.endsWith('.d.ts');

/** Comando de lint para um conjunto de arquivos (ou o projeto todo, se `files` vier vazio). */
export function lintCommand(project, files = []) {
  if (project.kind === 'backend') {
    // Config única na raiz para os 7 serviços.
    return { cwd: ROOT, bin: 'node_modules/eslint/bin/eslint.js', args: files.length ? files : [project.dir] };
  }
  if (project.kind === 'frontend') {
    const rel = files.map((f) => f.slice(project.dir.length + 1));
    return { cwd: path.join(ROOT, project.dir), bin: 'node_modules/eslint/bin/eslint.js', args: rel.length ? rel : ['.'] };
  }
  return null; // e2e não tem lint
}

/** Comando de typecheck (tsc --noEmit) do projeto. */
export function typecheckCommand(project) {
  const cwd = path.join(ROOT, project.dir);
  const args = project.kind === 'frontend' ? ['--noEmit', '-p', 'tsconfig.app.json'] : ['--noEmit'];
  return { cwd, bin: 'node_modules/typescript/bin/tsc', args };
}

/**
 * Roda o typecheck do projeto. Backends: qualquer erro reprova (o CI roda `tsc --noEmit` estrito).
 * Frontends: o CI não faz typecheck e há dívida de tipos antiga, então só reprovam erros nos
 * arquivos de `files` (os alterados). Sem `files`, o typecheck de frontend é pulado.
 * Devolve { ok, skipped, output }.
 */
export function runTypecheck(project, files = []) {
  if (project.kind === 'frontend' && files.length === 0) {
    return { ok: true, skipped: 'hub sem typecheck no CI; rode com arquivos alterados' };
  }
  const cmd = typecheckCommand(project);
  const bin = resolveBin(cmd);
  if (!bin) return { ok: true, skipped: 'typescript não instalado' };
  const res = spawnSync(process.execPath, [bin, ...cmd.args], {
    cwd: cmd.cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const lines = `${res.stdout ?? ''}${res.stderr ?? ''}`.split('\n').filter((l) => l.trim());
  if (res.status === 0) return { ok: true, output: '' };
  if (project.kind !== 'frontend') return { ok: false, output: lines.join('\n') };

  const wanted = new Set(files.map((f) => f.slice(project.dir.length + 1)));
  const own = lines.filter((l) => wanted.has(l.split('(')[0].trim().split(path.sep).join('/')));
  return own.length ? { ok: false, output: own.join('\n') } : { ok: true, output: '' };
}

/** Resolve o binário (node_modules do projeto ou da raiz). Devolve null se não houver. */
export function resolveBin(cmd) {
  const local = path.join(cmd.cwd, cmd.bin);
  if (existsSync(local)) return local;
  const root = path.join(ROOT, cmd.bin);
  return existsSync(root) ? root : null;
}
