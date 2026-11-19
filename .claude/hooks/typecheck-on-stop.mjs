#!/usr/bin/env node
// Hook Stop: antes do Claude encerrar o turno, roda `tsc --noEmit` nos projetos com arquivos .ts/.tsx
// alterados (não commitados). Com erro, sai com código 2 e o Claude continua para corrigir.
//
// - Cada estado de arquivos é verificado uma vez só (cache em .claude/hooks/.cache/, fora do git).
// - Se o Claude já está continuando por causa deste hook (stop_hook_active), não bloqueia de novo.
// - Hubs: só contam erros nos arquivos alterados (há dívida de tipos antiga e o CI não faz typecheck).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, affectedProjects, changedFiles, isTsSource, runTypecheck } from '../scripts/lib/projects.mjs';

const CACHE_DIR = path.join(ROOT, '.claude', 'hooks', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'typecheck.json');

function readCache() {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function signature(files) {
  const h = createHash('sha1');
  for (const f of [...files].sort()) {
    try {
      const s = statSync(path.join(ROOT, f));
      h.update(`${f}:${s.size}:${s.mtimeMs}\n`);
    } catch {
      h.update(`${f}:gone\n`);
    }
  }
  return h.digest('hex');
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    /* sem stdin: segue com padrão */
  }
  if (input.stop_hook_active) return 0;

  const projects = affectedProjects(changedFiles().filter(isTsSource));
  if (projects.length === 0) return 0;

  const cache = readCache();
  const failures = [];
  for (const project of projects) {
    const sig = signature(project.files);
    if (cache[project.dir] === sig) continue;
    const r = runTypecheck(project, project.files);
    cache[project.dir] = sig; // um bloqueio por estado, mesmo se falhar
    if (!r.ok) failures.push(`== ${project.dir}\n${r.output.split('\n').slice(0, 40).join('\n')}`);
  }

  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
  } catch {
    /* cache é só otimização */
  }

  if (failures.length) {
    process.stderr.write(
      `Typecheck falhou nos projetos alterados. Corrija os erros (ou explique ao usuário por que não):\n\n${failures.join('\n\n')}\n`,
    );
    return 2;
  }
  return 0;
}

process.exit(main());
