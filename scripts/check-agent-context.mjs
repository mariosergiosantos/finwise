#!/usr/bin/env node
// Valida o contexto de IA do monorepo: agents, skills e AGENTS.md.
//
//   node scripts/check-agent-context.mjs
//
// Confere:
//  - frontmatter de .claude/agents/*.md e .claude/skills/<nome>/SKILL.md (name igual ao arquivo/pasta, description);
//  - caminhos citados entre crases que não existem no repositório;
//  - premissas desatualizadas conhecidas (segredo interno HMAC, script com nome errado, pasta .agents/,
//    tokens no localStorage);
//  - agents, commands ou skills soltos em subprojetos (o Claude Code não os carrega quando a sessão
//    começa na raiz).
// Sai com código 1 se encontrar problema.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = [
  'auth-service', 'billing-service', 'core-finance-service', 'wealth-service', 'admin-service',
  'ai-service', 'notification-service', 'finwise-hub', 'admin-hub', 'e2e',
];

const problems = [];
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const fields = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z-]+):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  return fields;
}

// ── Agents e skills ──────────────────────────────────────────────────────────
const agentsDir = path.join(ROOT, '.claude', 'agents');
const skillsDir = path.join(ROOT, '.claude', 'skills');
const contextFiles = [];

for (const f of existsSync(agentsDir) ? readdirSync(agentsDir) : []) {
  if (!f.endsWith('.md')) continue;
  const file = path.join(agentsDir, f);
  contextFiles.push(file);
  const fm = frontmatter(read(file));
  if (!fm) problems.push(`${rel(file)}: sem frontmatter`);
  else {
    if (fm.name !== f.replace(/\.md$/, '')) problems.push(`${rel(file)}: name "${fm.name}" difere do arquivo`);
    if (!fm.description) problems.push(`${rel(file)}: sem description`);
  }
}

for (const entry of existsSync(skillsDir) ? readdirSync(skillsDir) : []) {
  const dir = path.join(skillsDir, entry);
  if (!statSync(dir).isDirectory()) {
    problems.push(`${rel(dir)}: skill precisa ser pasta com SKILL.md`);
    continue;
  }
  const file = path.join(dir, 'SKILL.md');
  if (!existsSync(file)) {
    problems.push(`${rel(dir)}: falta SKILL.md`);
    continue;
  }
  contextFiles.push(file);
  const refs = path.join(dir, 'references');
  if (existsSync(refs)) for (const r of readdirSync(refs)) contextFiles.push(path.join(refs, r));
  const fm = frontmatter(read(file));
  if (!fm) problems.push(`${rel(file)}: sem frontmatter`);
  else {
    if (fm.name !== entry) problems.push(`${rel(file)}: name "${fm.name}" difere da pasta`);
    if (!fm.description) problems.push(`${rel(file)}: sem description`);
  }
}

// ── Configuração solta em subprojetos ────────────────────────────────────────
for (const p of PROJECTS) {
  for (const sub of ['.claude/agents', '.claude/commands', '.claude/skills', '.agents']) {
    if (existsSync(path.join(ROOT, p, sub))) {
      problems.push(`${p}/${sub}: não é carregado quando a sessão começa na raiz; mova para .claude/ da raiz`);
    }
  }
}

// ── Arquivos de entrada ──────────────────────────────────────────────────────
contextFiles.push(path.join(ROOT, 'AGENTS.md'));
for (const p of PROJECTS) {
  for (const f of ['AGENTS.md', 'CLAUDE.md']) {
    const file = path.join(ROOT, p, f);
    if (existsSync(file)) contextFiles.push(file);
  }
}
const projectDocs = path.join(ROOT, 'finwise-hub', '.claude', 'project');
if (existsSync(projectDocs)) for (const f of readdirSync(projectDocs)) contextFiles.push(path.join(projectDocs, f));

// ── Caminhos citados e premissas desatualizadas ──────────────────────────────
const PATH_LIKE = /^[\w.@-]+(\/[\w.@[\]-]+)+\/?$/;
const HAS_EXT = /\.(ts|tsx|mjs|js|json|md|conf|prisma|yml|yaml|sh|css|cmd|ps1)$/;

function pathExists(token, file) {
  const candidates = [
    ROOT,
    path.dirname(file),
    ...PROJECTS.flatMap((p) => [path.join(ROOT, p), path.join(ROOT, p, 'src'), path.join(ROOT, p, 'src', 'modules')]),
  ];
  // Arquivo dentro de uma skill (references/..) ou de um projeto citado pelo nome do projeto.
  return candidates.some((base) => existsSync(path.join(base, token)));
}

const STALE = [
  { re: /INTERNAL_JWT_SECRET/, msg: 'segredo HMAC compartilhado foi trocado por chaves Ed25519 (INTERNAL_JWT_PRIVATE_KEY / INTERNAL_JWT_PUBLIC_KEYS)' },
  { re: /test:covarage/, msg: 'o script se chama test:coverage' },
  { re: /\.agents\//, msg: 'a pasta .agents/ foi migrada para .claude/' },
  { re: /(finwise|admin)-(refresh-)?token/, msg: 'tokens não ficam mais no localStorage (access em memória, refresh em cookie HttpOnly)' },
  { re: /import_transactions/, msg: 'a feature key de importação é invoice_parsing' },
];
// Linhas que citam a premissa antiga justamente para dizer que ela acabou.
const HISTORICAL = /não existe mais|não mais|foram removid|foi removid|foi migrad|substituíd|antes um|premissas desatualizadas/i;
const STALE_EXEMPT = new Set(['.claude/skills/agent-governance/SKILL.md']);

for (const file of contextFiles) {
  if (!existsSync(file) || statSync(file).isDirectory()) continue;
  const lines = read(file).split('\n');
  const r = rel(file);
  let inFence = false;
  lines.forEach((line, i) => {
    if (line.trim().startsWith('```')) inFence = !inFence;
    if (!STALE_EXEMPT.has(r) && !HISTORICAL.test(line)) {
      for (const s of STALE) if (s.re.test(line)) problems.push(`${r}:${i + 1}: ${s.msg}`);
    }
    // Bloco de código, item riscado ou linha histórica: caminho antigo citado de propósito.
    if (inFence || /^\s*- ~~/.test(line) || HISTORICAL.test(line)) return;
    for (const m of line.matchAll(/`([^`\s]+)`/g)) {
      const token = m[1];
      if (token.startsWith('/') || token.includes('*') || token.includes('<') || token.includes(':')) continue;
      if (!PATH_LIKE.test(token) || !(HAS_EXT.test(token) || token.endsWith('/'))) continue;
      if (!pathExists(token.replace(/\/$/, ''), file)) problems.push(`${r}:${i + 1}: caminho não existe: ${token}`);
    }
  });
}

if (problems.length) {
  console.log(`${problems.length} problema(s) no contexto de IA:\n`);
  for (const p of problems) console.log(`- ${p}`);
  process.exit(1);
}
console.log(`Contexto de IA ok (${contextFiles.length} arquivos verificados).`);
