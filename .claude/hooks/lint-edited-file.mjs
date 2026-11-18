#!/usr/bin/env node
// Hook PostToolUse (Edit|Write|MultiEdit): roda o ESLint no arquivo que acabou de ser editado.
// Com erro de lint, sai com código 2 e o Claude recebe a saída para corrigir na hora.
// Avisos (warnings) não bloqueiam.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, lintCommand, projectOf, resolveBin, toRepoPath } from '../scripts/lib/projects.mjs';

const LINTABLE = /\.(ts|tsx|mts|cts)$/;
const SKIP = /(^|\/)(node_modules|dist|build|coverage|generated)\//;

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return 0;
  }
  const file = input?.tool_input?.file_path;
  if (!file || !LINTABLE.test(file) || file.endsWith('.d.ts')) return 0;

  const abs = path.isAbsolute(file) ? file : path.resolve(input.cwd ?? ROOT, file);
  if (!existsSync(abs)) return 0;
  const rel = toRepoPath(abs);
  if (rel.startsWith('..') || SKIP.test(rel)) return 0;

  const project = projectOf(rel);
  if (!project) return 0;
  const cmd = lintCommand(project, [rel]);
  const bin = cmd && resolveBin(cmd);
  if (!bin) return 0;

  const res = spawnSync(process.execPath, [bin, '--quiet', ...cmd.args], {
    cwd: cmd.cwd,
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (res.status === 1) {
    process.stderr.write(`ESLint encontrou erros em ${rel}. Corrija antes de seguir:\n${res.stdout}${res.stderr}`);
    return 2;
  }
  return 0; // 0 = limpo; outros códigos (config quebrada, timeout) não travam o trabalho
}

process.exit(main());
